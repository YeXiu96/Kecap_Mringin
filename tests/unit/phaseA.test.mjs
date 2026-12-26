import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mringin-phase-a-"));
const outFile = path.join(tempDir, "domainRules.cjs");

await build({
  entryPoints: [path.join(root, "src/services/domainRules.ts")],
  outfile: outFile,
  bundle: true,
  platform: "node",
  format: "cjs",
  alias: {
    "@": path.join(root, "src"),
  },
});

const require = createRequire(import.meta.url);
const rules = require(outFile);

const ownerActive = { id: "owner-1", fullName: "Owner", role: "owner", isActive: true, createdAt: "2026-01-01" };
const salesCreator = { id: "sales-1", fullName: "Sales A", role: "sales", isActive: true, createdAt: "2026-01-01" };
const salesReplacement = { id: "sales-2", fullName: "Sales B", role: "sales", isActive: true, createdAt: "2026-01-01" };
const salesInactive = { id: "sales-3", fullName: "Sales C", role: "sales", isActive: false, createdAt: "2026-01-01" };

const consignmentNote = {
  creatorSalesId: "sales-1",
  assignedSalesId: "sales-2",
  noteType: "CONSIGNMENT",
  lifecycleStatus: "ACTIVE",
};

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test("Sisa titipan menghitung qty_initial - qty_paid - qty_withdrawn - qty_damaged", () => {
  assert.equal(
    rules.calculateRemainingConsignment({ qtyInitial: 15, qtyPaid: 6, qtyWithdrawn: 3, qtyDamaged: 2 }),
    4
  );
  assert.equal(
    rules.calculateRemainingConsignment({ qtyInitial: 15, qtyPaid: 10, qtyWithdrawn: 3, qtyDamaged: 2 }),
    0
  );
});

test("Nota Titip Jual tetap RED saat belum bayar, berubah WHITE sejak bayar pertama (tetap ACTIVE jika sisa > 0)", () => {
  const unpaidPartialWithdrawn = [
    { qtyInitial: 10, qtyPaid: 0, qtyWithdrawn: 2, qtyDamaged: 0 }, // sisa 8, belum bayar
  ];
  assert.equal(rules.isNoteCompleted(unpaidPartialWithdrawn), false);
  assert.equal(rules.deriveNoteColorStatus("CONSIGNMENT", unpaidPartialWithdrawn), "RED");
  assert.equal(rules.deriveNoteLifecycleStatus("ACTIVE", "CONSIGNMENT", unpaidPartialWithdrawn), "ACTIVE");

  const partialPaidItems = [
    { qtyInitial: 10, qtyPaid: 4, qtyWithdrawn: 2, qtyDamaged: 0 }, // sisa 4, sudah bayar sebagian
    { qtyInitial: 5, qtyPaid: 5, qtyWithdrawn: 0, qtyDamaged: 0 },  // sisa 0
  ];
  assert.equal(rules.isNoteCompleted(partialPaidItems), false);
  assert.equal(rules.deriveNoteColorStatus("CONSIGNMENT", partialPaidItems), "WHITE");
  assert.equal(rules.deriveNoteLifecycleStatus("ACTIVE", "CONSIGNMENT", partialPaidItems), "ACTIVE");

  const doneItems = [
    { qtyInitial: 10, qtyPaid: 6, qtyWithdrawn: 3, qtyDamaged: 1 }, // sisa 0
    { qtyInitial: 5, qtyPaid: 5, qtyWithdrawn: 0, qtyDamaged: 0 },  // sisa 0
  ];
  assert.equal(rules.isNoteCompleted(doneItems), true);
  assert.equal(rules.deriveNoteColorStatus("CONSIGNMENT", doneItems), "WHITE");
  assert.equal(rules.deriveNoteLifecycleStatus("ACTIVE", "CONSIGNMENT", doneItems), "COMPLETED");
});

test("Akun nonaktif ditolak untuk akses fitur owner maupun sales", () => {
  assert.equal(rules.canAccessOwnerFeature(ownerActive), true);
  assert.equal(rules.canAccessOwnerFeature(salesCreator), false);
  assert.equal(rules.canAccessSalesFeature(salesCreator), true);
  assert.equal(rules.canAccessSalesFeature(salesInactive), false);
});

test("Isi nota hanya boleh diubah pembuatnya (atau owner), sales pengganti ditolak", () => {
  assert.equal(rules.canEditNoteContent(salesCreator, consignmentNote), true);
  assert.equal(rules.canEditNoteContent(salesReplacement, consignmentNote), false);
  assert.equal(rules.canEditNoteContent(ownerActive, consignmentNote), true);
  assert.equal(rules.canEditNoteContent(salesInactive, consignmentNote), false);
});

test("Sales pengganti boleh menambah pembayaran pada nota titip jual aktif", () => {
  assert.equal(rules.canAddNotePayment(salesCreator, consignmentNote), true);
  assert.equal(rules.canAddNotePayment(salesReplacement, consignmentNote), true);
  assert.equal(rules.canAddNotePayment(salesInactive, consignmentNote), false);
  assert.equal(
    rules.canAddNotePayment(salesReplacement, { ...consignmentNote, lifecycleStatus: "COMPLETED" }),
    false
  );
});

test("Nota yang sudah ada pembayaran/setoran hanya bisa dibatalkan oleh owner", () => {
  assert.equal(rules.canCancelNote(salesCreator, consignmentNote, false), true);
  assert.equal(rules.canCancelNote(salesCreator, consignmentNote, true), false);
  assert.equal(rules.canCancelNote(ownerActive, consignmentNote, true), true);
});

test("Owner tidak mencatat pembayaran atau retur; retur ditutup saat nota batal atau titipan selesai", () => {
  assert.equal(rules.canAddNotePayment(ownerActive, consignmentNote), false);
  assert.equal(rules.canRecordReturn(ownerActive, consignmentNote), false);
  assert.equal(rules.canRecordReturn(salesCreator, consignmentNote), true);
  assert.equal(rules.canRecordReturn(salesCreator, { ...consignmentNote, lifecycleStatus: "COMPLETED" }), false);
  assert.equal(
    rules.canRecordReturn(salesCreator, { ...consignmentNote, noteType: "UPFRONT", lifecycleStatus: "COMPLETED" }),
    true
  );
});

test("Transaksi pukul 06.00 masuk tanggal hari itu menurut jam HP, bukan UTC", () => {
  const morning = new Date(2026, 11, 26, 6, 0);
  assert.equal(rules.localDateKey(morning.toISOString()), "2026-12-26");
  assert.equal(rules.isSameCalendarDay(morning.toISOString(), new Date(2026, 11, 26, 20, 0).toISOString()), true);
});

test("Salah input pickup/kembali barang hanya boleh dibatalkan di hari yang sama", () => {
  const todayIso = "2026-12-24T09:00:00.000Z";
  const sameDayNow = "2026-12-24T14:00:00.000Z";
  const nextDayNow = "2026-12-25T08:00:00.000Z";
  const pickupMov = {
    movementType: "SALES_PICKUP",
    salesId: "sales-1",
    createdBy: "sales-1",
    createdAt: todayIso,
  };
  assert.equal(rules.canCancelStockMovement(salesCreator, pickupMov, sameDayNow), true);
  assert.equal(rules.canCancelStockMovement(salesReplacement, pickupMov, sameDayNow), false);
  assert.equal(rules.canCancelStockMovement(ownerActive, pickupMov, sameDayNow), true);
  assert.equal(rules.canCancelStockMovement(salesCreator, pickupMov, nextDayNow), false);
  assert.equal(
    rules.canCancelStockMovement(salesCreator, { ...pickupMov, cancelledAt: sameDayNow }, sameDayNow),
    false
  );
});

fs.rmSync(tempDir, { recursive: true, force: true });
console.log(`\nTotal ${passed} unit test Tahap (a) lolos.`);
