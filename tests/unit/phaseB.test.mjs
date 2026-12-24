import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mringin-phase-b-"));
const outFile = path.join(tempDir, "calculationService.cjs");

await build({
  entryPoints: [path.join(root, "src/services/calculationService.ts")],
  outfile: outFile,
  bundle: true,
  platform: "node",
  format: "cjs",
  alias: {
    "@": path.join(root, "src"),
  },
});

const require = createRequire(import.meta.url);
const calc = require(outFile);

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const kecapManis = {
  id: "prod-1",
  name: "Kecap Mringin Manis 240ml",
  variant: "Manis",
  sizeMl: 240,
  warehouseStock: 100,
  factoryPrice: 8000,
  salesMargin: 1500,
  storePrice: 9500,
  retailPrice: 11000,
  isActive: true,
  updatedAt: "2026-01-01",
};

const kecapPedas = {
  id: "prod-2",
  name: "Kecap Mringin Pedas 240ml",
  variant: "Pedas",
  sizeMl: 240,
  warehouseStock: 50,
  factoryPrice: 9000,
  salesMargin: 1500,
  storePrice: 10500,
  retailPrice: 12000,
  isActive: true,
  updatedAt: "2026-01-01",
};

test("Hitungan uang Bayar di Awal 15 botol sesuai contoh dokumen (142.500 / 120.000 / 22.500)", () => {
  const res = calc.calculateItemAmounts(15, 8000, 1500, 9500);
  assert.deepEqual(res, {
    storeBill: 142500,
    factoryAmount: 120000,
    salesAmount: 22500,
  });
});

test("Multi-item snapshot menyalin harga saat distribusi dan tidak terpengaruh perubahan harga master", () => {
  const productMap = new Map([
    [kecapManis.id, { ...kecapManis }],
    [kecapPedas.id, { ...kecapPedas }],
  ]);

  let seq = 1;
  const { items, upfrontPayments } = calc.buildNoteSnapshotItems(
    "note-1",
    productMap,
    [
      { productId: "prod-1", qty: 10 },
      { productId: "prod-2", qty: 5 },
    ],
    "UPFRONT",
    () => `id-${seq++}`
  );

  // Ubah harga master setelah nota dibuat
  productMap.get("prod-1").factoryPrice = 99999;
  productMap.get("prod-1").storePrice = 99999;

  const totals = calc.calculateNoteTotals(items);
  assert.equal(totals.totalQty, 15);
  assert.equal(totals.totalStoreBill, 10 * 9500 + 5 * 10500); // 147.500
  assert.equal(totals.totalFactoryAmount, 10 * 8000 + 5 * 9000); // 125.000
  assert.equal(totals.totalSalesAmount, 15 * 1500); // 22.500

  // Nota UPFRONT wajib membuat baris note_payments dengan settlementId = null
  assert.equal(upfrontPayments.length, 2);
  assert.equal(upfrontPayments[0].settlementId, null);
  assert.equal(upfrontPayments[0].factoryAmount, 80000);
});

test("Nota CONSIGNMENT tidak membuat note_payments awal dan qtyPaid = 0", () => {
  const productMap = new Map([[kecapManis.id, kecapManis]]);
  let seq = 1;
  const { items, upfrontPayments } = calc.buildNoteSnapshotItems(
    "note-2",
    productMap,
    [{ productId: "prod-1", qty: 15 }],
    "CONSIGNMENT",
    () => `id-${seq++}`
  );
  assert.equal(items[0].qtyPaid, 0);
  assert.equal(upfrontPayments.length, 0);
});

test("Mutasi stok Gudang -> Sales -> Distribusi menjaga keseimbangan dan menolak stok kurang", () => {
  const afterTransfer = calc.applyWarehouseToSales(100, 5, 20);
  assert.deepEqual(afterTransfer, { warehouseStock: 80, salesGoodQty: 25 });

  const afterDist = calc.applyDistributionStock(afterTransfer.salesGoodQty, 15);
  assert.deepEqual(afterDist, { salesGoodQty: 10 });

  assert.throws(() => calc.applyWarehouseToSales(10, 0, 15), /Stok gudang tidak mencukupi/);
  assert.throws(() => calc.applyDistributionStock(10, 12), /Stok bawaan sales tidak mencukupi/);
});

fs.rmSync(tempDir, { recursive: true, force: true });
console.log(`\nTotal ${passed} unit test Tahap (b) lolos.`);
