import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mringin-phase-c-"));
const calcOut = path.join(tempDir, "calculationService.cjs");
const rulesOut = path.join(tempDir, "domainRules.cjs");

await Promise.all([
  build({
    entryPoints: [path.join(root, "src/services/calculationService.ts")],
    outfile: calcOut,
    bundle: true,
    platform: "node",
    format: "cjs",
    alias: { "@": path.join(root, "src") },
  }),
  build({
    entryPoints: [path.join(root, "src/services/domainRules.ts")],
    outfile: rulesOut,
    bundle: true,
    platform: "node",
    format: "cjs",
    alias: { "@": path.join(root, "src") },
  }),
]);

const require = createRequire(import.meta.url);
const calc = require(calcOut);
const rules = require(rulesOut);

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const baseItem = {
  id: "item-1",
  noteId: "note-1",
  productId: "prod-1",
  productNameSnapshot: "Kecap Mringin 240ml",
  qtyInitial: 15,
  qtyPaid: 0,
  qtyWithdrawn: 0,
  qtyDamaged: 0,
  factoryPriceSnapshot: 8000,
  salesMarginSnapshot: 1500,
  storePriceSnapshot: 9500,
};

test("Pembayaran bertahap Titip Jual (15 -> bayar 10 -> sisa 5 WHITE/ACTIVE -> bayar 5 -> WHITE/COMPLETED)", () => {
  const step1 = calc.applyConsignmentPayment(baseItem, 10, "sales-1", "pay-1", "2026-01-01");
  assert.equal(step1.payment.amountReceived, 95000);
  assert.equal(step1.payment.factoryAmount, 80000);
  assert.equal(step1.payment.salesAmount, 15000);
  assert.equal(step1.payment.settlementId, null);
  assert.equal(rules.calculateRemainingConsignment(step1.item), 5);
  assert.equal(rules.deriveNoteColorStatus("CONSIGNMENT", [step1.item]), "WHITE");
  assert.equal(rules.deriveNoteLifecycleStatus("ACTIVE", "CONSIGNMENT", [step1.item]), "ACTIVE");

  const step2 = calc.applyConsignmentPayment(step1.item, 5, "sales-2", "pay-2", "2026-01-02");
  assert.equal(rules.calculateRemainingConsignment(step2.item), 0);
  assert.equal(rules.deriveNoteColorStatus("CONSIGNMENT", [step2.item]), "WHITE");
  assert.equal(rules.deriveNoteLifecycleStatus("ACTIVE", "CONSIGNMENT", [step2.item]), "COMPLETED");
});

test("Server/service menolak pembayaran melebihi sisa titipan", () => {
  const step1 = calc.applyConsignmentPayment(baseItem, 10, "sales-1", "pay-1", "2026-01-01");
  assert.throws(
    () => calc.applyConsignmentPayment(step1.item, 6, "sales-1", "pay-2", "2026-01-02"),
    /melebihi sisa titipan/
  );
});

test("Penarikan sebagian mengurangi sisa titipan dan menambah stok layak sales", () => {
  const step1 = calc.applyConsignmentPayment(baseItem, 10, "sales-1", "pay-1", "2026-01-01");
  const w1 = calc.applyConsignmentWithdrawal(step1.item, 4, 3);
  assert.equal(w1.salesGoodQty, 7);
  assert.equal(rules.calculateRemainingConsignment(w1.item), 2);
  assert.equal(rules.deriveNoteLifecycleStatus("ACTIVE", "CONSIGNMENT", [w1.item]), "ACTIVE");

  const w2 = calc.applyConsignmentWithdrawal(w1.item, w1.salesGoodQty, 2);
  assert.equal(w2.salesGoodQty, 9);
  assert.equal(rules.calculateRemainingConsignment(w2.item), 0);
  assert.equal(rules.deriveNoteLifecycleStatus("ACTIVE", "CONSIGNMENT", [w2.item]), "COMPLETED");
});

test("Retur UPFRONT (REPLACE_GOOD) memotong stok layak sales & menambah stok rusak sales", () => {
  const upfrontItem = { ...baseItem, qtyPaid: 15 };
  const ret = calc.applyReturnRecord("UPFRONT", upfrontItem, 5, 1, 2);
  assert.equal(ret.resolution, "REPLACE_GOOD");
  assert.equal(ret.salesGoodQty, 3);
  assert.equal(ret.salesDamagedQty, 3);

  assert.throws(
    () => calc.applyReturnRecord("UPFRONT", upfrontItem, 1, 0, 2),
    /tidak cukup untuk mengganti retur/
  );
});

test("Retur CONSIGNMENT (PRODUCTION_LOSS) menambah qtyDamaged (tidak ditagih) & stok rusak sales", () => {
  const step1 = calc.applyConsignmentPayment(baseItem, 13, "sales-1", "pay-1", "2026-01-01");
  const ret = calc.applyReturnRecord("CONSIGNMENT", step1.item, 5, 0, 2);
  assert.equal(ret.resolution, "PRODUCTION_LOSS");
  assert.equal(ret.item.qtyDamaged, 2);
  assert.equal(ret.salesGoodQty, 5);
  assert.equal(ret.salesDamagedQty, 2);
  assert.equal(rules.calculateRemainingConsignment(ret.item), 0);
  assert.equal(rules.deriveNoteLifecycleStatus("ACTIVE", "CONSIGNMENT", [ret.item]), "COMPLETED");
});

fs.rmSync(tempDir, { recursive: true, force: true });
console.log(`\nTotal ${passed} unit test Tahap (c) lolos.`);
