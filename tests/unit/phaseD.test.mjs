import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mringin-phase-d-"));
const outFile = path.join(tempDir, "calculationService.cjs");

await build({
  entryPoints: [path.join(root, "src/services/calculationService.ts")],
  outfile: outFile,
  bundle: true,
  platform: "node",
  format: "cjs",
  alias: { "@": path.join(root, "src") },
});

const require = createRequire(import.meta.url);
const calc = require(outFile);

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test("Setoran hanya menghitung note_payments yang settlementId = null (mencegah double count)", () => {
  const payments = [
    { factoryAmount: 120000, salesAmount: 22500, settlementId: null },        // UPFRONT baru
    { factoryAmount: 80000, salesAmount: 15000, settlementId: null },         // CONSIGNMENT laku 10
    { factoryAmount: 40000, salesAmount: 7500, settlementId: "settle-old" },  // sudah disetor
  ];
  const inventories = [
    { goodQty: 12, damagedQty: 2 },
    { goodQty: 5, damagedQty: 1 },
  ];

  const expected = calc.calculateExpectedSettlement(payments, inventories);
  assert.deepEqual(expected, {
    expectedCash: 200000,
    expectedSalesMargin: 37500,
    expectedGoodStock: 17,
    expectedDamagedStock: 3,
  });
});

test("Rumus rekonsiliasi barang: diambil + ditarik = diserahkan + dikembalikan + sisa layak + rusak", () => {
  // Sales ambil 30 dari gudang + tarik 5 dari toko = 35
  // Diserahkan ke toko 20 + dikembalikan ke gudang 5 + sisa layak 8 + rusak 2 = 35
  const balanced = calc.reconcileStockFormula({
    takenFromWarehouse: 30,
    withdrawnFromStore: 5,
    deliveredToStore: 20,
    returnedToWarehouse: 5,
    remainingGood: 8,
    damaged: 2,
  });
  assert.deepEqual(balanced, { leftSide: 35, rightSide: 35, isBalanced: true, diff: 0 });

  // Selisih kurang 1 botol
  const mismatch = calc.reconcileStockFormula({
    takenFromWarehouse: 30,
    withdrawnFromStore: 5,
    deliveredToStore: 20,
    returnedToWarehouse: 5,
    remainingGood: 7,
    damaged: 2,
  });
  assert.deepEqual(mismatch, { leftSide: 35, rightSide: 34, isBalanced: false, diff: -1 });

  // Pengembalian sisa layak dari sales ke gudang
  const ret = calc.applySalesReturnToWarehouse(50, 12, 5);
  assert.deepEqual(ret, { warehouseStock: 55, salesGoodQty: 7 });
  assert.throws(() => calc.applySalesReturnToWarehouse(50, 3, 5), /tidak mencukupi/);
});

test("Rumus rekonsiliasi uang setoran mendeteksi cocok vs selisih", () => {
  assert.deepEqual(calc.reconcileCashFormula(200000, 200000), {
    expectedCash: 200000,
    submittedCash: 200000,
    isBalanced: true,
    diff: 0,
  });
  assert.deepEqual(calc.reconcileCashFormula(200000, 190000), {
    expectedCash: 200000,
    submittedCash: 190000,
    isBalanced: false,
    diff: -10000,
  });
});

fs.rmSync(tempDir, { recursive: true, force: true });
console.log(`\nTotal ${passed} unit test Tahap (d) lolos.`);
