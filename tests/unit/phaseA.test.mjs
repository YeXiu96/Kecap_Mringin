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

test("Penarikan sebagian menjaga nota tetap RED/ACTIVE; COMPLETED hanya jika semua item sisa = 0", () => {
  const partialItems = [
    { qtyInitial: 10, qtyPaid: 4, qtyWithdrawn: 2, qtyDamaged: 0 }, // sisa 4
    { qtyInitial: 5, qtyPaid: 5, qtyWithdrawn: 0, qtyDamaged: 0 },  // sisa 0
  ];
  assert.equal(rules.isNoteCompleted(partialItems), false);
  assert.equal(rules.deriveNoteColorStatus("CONSIGNMENT", partialItems), "RED");
  assert.equal(rules.deriveNoteLifecycleStatus("ACTIVE", "CONSIGNMENT", partialItems), "ACTIVE");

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

fs.rmSync(tempDir, { recursive: true, force: true });
console.log(`\nTotal ${passed} unit test Tahap (a) lolos.`);
