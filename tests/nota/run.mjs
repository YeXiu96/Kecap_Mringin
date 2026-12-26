// Uji antrean nota sales. Jalankan: npm run test:nota
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp, openDevice } from "./device.mjs";
import { OWNER, SALES_A, SALES_B, startServer } from "./server.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mringin-nota-"));
const appFile = path.join(temp, "app.cjs");
await buildApp(root, appFile);
const server = await startServer(path.join(root, "supabase_schema.sql"));
const warn = console.warn;
console.warn = () => {};

let files = 0;
const newFile = () => path.join(temp, `hp-${(files += 1)}.db`);
const open = (file, userId = SALES_A) => openDevice(appFile, server, file, userId);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Menunggu antrean kosong tanpa menekan tombol sinkron apa pun. */
async function drained(app, userId = SALES_A) {
  for (let i = 0; i < 300; i += 1) {
    const status = await app.sync.getSyncStatus(userId);
    if (status.pendingOutbox + status.pendingMedia === 0) return status;
    await wait(20);
  }
  throw new Error("Antrean tidak kunjung kosong.");
}

async function loadForm(app, salesId = SALES_A) {
  const [[store], [product], [stock]] = await Promise.all([
    app.inventory.fetchStores(),
    app.inventory.fetchProducts(),
    app.inventory.fetchSalesInventory(salesId),
  ]);
  await app.notes.fetchNotes();
  await app.settlements.fetchSettlements(salesId);
  await app.settlements.fetchUnsettledPayments(salesId);
  await wait(10);
  return { store, product, stock };
}

const createNote = (app, { store, product }, qty, extra = {}) =>
  app.notes.createDistributionNote({
    storeId: store.id,
    noteType: "CONSIGNMENT",
    items: [{ productId: product.id, qty }],
    salesId: SALES_A,
    ...extra,
  });

async function pay(app, noteId, qtyPaid) {
  const detail = await app.notes.fetchNoteDetail(noteId);
  return app.notes.recordConsignmentPayment({ noteId, noteItemId: detail.items[0].id, qtyPaid, salesId: SALES_A });
}

const stockShown = (app) => app.inventory.getCachedSalesInventory()[0].goodQty;
const one = async (sql, params) => (await server.query(sql, params))[0];
const serverStock = async (id = SALES_A) =>
  (await one("select good_qty from public.sales_inventory where sales_id = $1", [id])).good_qty;

const scenarios = {
  async "Aplikasi mati saat nota sedang dikirim: nota tetap terkirim, satu kali"() {
    for (const mode of ["hang", "lost-reply"]) {
      await server.reset();
      const file = newFile();
      const app = open(file);
      const form = await loadForm(app);
      server.mode = mode;
      void createNote(app, form, 12);
      await wait(15);
      app.kill();
      server.mode = "up";
      const reopened = open(file);
      void reopened.sync.syncAll(SALES_A);
      await drained(reopened);
      assert.equal((await one("select count(*)::int n from public.notes")).n, 1);
      assert.equal(await serverStock(), 88);
      reopened.kill();
    }
  },

  async "Aplikasi mati saat pembayaran sedang dikirim: pembayaran tetap terkirim, satu kali"() {
    await server.reset();
    const file = newFile();
    const app = open(file);
    const { id } = await createNote(app, await loadForm(app), 15);
    await app.notes.fetchNoteDetail(id);
    server.mode = "hang";
    void pay(app, id, 10);
    await wait(200);
    app.kill();
    server.mode = "up";
    const reopened = open(file);
    void reopened.sync.syncAll(SALES_A);
    await drained(reopened);
    const total = await one("select count(*)::int n, sum(qty_paid)::int qty from public.note_payments");
    assert.deepEqual(total, { n: 1, qty: 10 });
    reopened.kill();
  },

  async "Pembayaran offline langsung mengurangi sisa, jadi tidak diinput dua kali"() {
    await server.reset();
    const app = open(newFile());
    const { id } = await createNote(app, await loadForm(app), 15);
    await app.notes.fetchNoteDetail(id);
    server.mode = "offline";
    assert.equal((await pay(app, id, 10)).queued, true);

    const detail = await app.notes.fetchNoteDetail(id);
    assert.equal(detail.items[0].qtyPaid, 10);
    assert.equal(detail.note.syncState, "pending");
    assert.equal(detail.payments[0].amountReceived, 95_000);
    assert.equal((await app.notes.fetchNotes())[0].items[0].qtyPaid, 10);
    assert.equal((await app.settlements.fetchUnsettledPayments(SALES_A))[0].factoryAmount, 80_000);

    server.mode = "up";
    await drained(app);
    const synced = await app.notes.fetchNoteDetail(id);
    assert.equal(synced.items[0].qtyPaid, 10);
    assert.equal(synced.note.syncState, undefined);
    assert.equal(synced.payments.length, 1);
    app.kill();
  },

  async "Nota offline langsung tampil dan stok bawaan berkurang, juga setelah aplikasi dibuka ulang"() {
    await server.reset();
    const file = newFile();
    let app = open(file);
    const form = await loadForm(app);
    server.mode = "offline";
    const { id, queued } = await createNote(app, form, 12, { localPhoto: { uri: "file:///nota.jpg", base64: "Zm90bw==" } });
    assert.equal(queued, true);
    for (const round of ["sebelum", "sesudah"]) {
      const [entry] = await app.notes.fetchNotes();
      assert.equal(entry.note.id, id, round);
      assert.equal(entry.note.syncState, "pending");
      assert.equal(entry.items[0].storePriceSnapshot, 9_500);
      assert.equal((await app.inventory.fetchSalesInventory(SALES_A))[0].goodQty, 88);
      if (round === "sebelum") {
        app.kill();
        app = open(file);
      }
    }
    server.mode = "up";
    void app.sync.syncAll(SALES_A);
    await drained(app);
    const notes = await app.notes.fetchNotes();
    assert.equal(notes.length, 1);
    assert.equal(notes[0].note.syncState, undefined);
    assert.equal((await app.inventory.fetchSalesInventory(SALES_A))[0].goodQty, 88);
    assert.equal(await serverStock(), 88);
    app.kill();
  },

  async "Error 500 dan sesi habis pulih sendiri tanpa sinkron manual"() {
    for (const mode of ["error-500", "expired"]) {
      await server.reset();
      const app = open(newFile());
      const form = await loadForm(app);
      server.mode = mode;
      assert.equal((await createNote(app, form, 12)).queued, true);
      if (mode === "error-500") {
        await wait(150);
        server.mode = "up";
      }
      assert.equal((await drained(app)).failedOutbox, 0);
      assert.equal((await one("select count(*)::int n from public.notes")).n, 1);
      if (mode === "expired") assert.ok(app.phone.refreshed > 0);
      app.kill();
    }
  },

  async "Setoran offline dilaporkan belum terkirim dan dihitung benar setelah terkirim"() {
    await server.reset();
    const app = open(newFile());
    const { id } = await createNote(app, await loadForm(app), 15);
    await app.notes.fetchNoteDetail(id);
    server.mode = "offline";
    await pay(app, id, 10);
    const result = await app.settlements.submitDailySettlement({
      submittedCash: 80_000, submittedGoodStock: 85, submittedDamagedStock: 0, salesId: SALES_A,
    });
    assert.equal(result.queued, true);
    const [shown] = await app.settlements.fetchSettlements(SALES_A);
    assert.equal(shown.syncState, "pending");
    assert.equal(shown.expectedCash, 80_000);
    assert.equal((await app.settlements.fetchUnsettledPayments(SALES_A)).length, 0);

    server.mode = "up";
    await drained(app);
    const saved = await one("select expected_cash, submitted_cash from public.settlements");
    assert.deepEqual(saved, { expected_cash: 80_000, submitted_cash: 80_000 });
    assert.equal((await app.settlements.fetchSettlements(SALES_A))[0].syncState, undefined);
    app.kill();
  },

  async "Penolakan aturan bisnis: saat online langsung dibatalkan, saat offline ditandai dan bisa dihapus"() {
    await server.reset();
    const app = open(newFile());
    const form = await loadForm(app);
    await assert.rejects(createNote(app, form, 500), /tidak mencukupi/);
    assert.deepEqual(await app.sync.getSyncStatus(SALES_A), { pendingOutbox: 0, failedOutbox: 0, pendingMedia: 0 });

    server.mode = "offline";
    const { id } = await createNote(app, form, 60);
    await server.query("update public.sales_inventory set good_qty = 10 where sales_id = $1", [SALES_A]);
    server.mode = "up";
    assert.equal((await drained(app)).failedOutbox, 1);
    const [entry] = await app.notes.fetchNotes();
    assert.equal(entry.note.syncState, "failed");
    assert.match(entry.note.syncError, /tidak mencukupi/);
    assert.equal((await app.inventory.fetchSalesInventory(SALES_A))[0].goodQty, 10);
    await app.sync.discardFailedOperations(SALES_A, id);
    assert.equal((await app.notes.fetchNotes()).length, 0);
    app.kill();
  },

  async "Antrean satu akun tidak terkirim atas nama akun lain"() {
    await server.reset();
    const app = open(newFile());
    const form = await loadForm(app);
    server.mode = "offline";
    await createNote(app, form, 12);
    app.login(SALES_B);
    server.mode = "up";
    assert.equal((await app.notes.fetchNotes()).length, 0);
    await app.sync.syncAll(SALES_B);
    await wait(150);
    assert.equal((await one("select count(*)::int n from public.notes")).n, 0);
    app.login(SALES_A);
    void app.sync.syncAll(SALES_A);
    await drained(app);
    assert.equal((await one("select creator_sales_id id from public.notes")).id, SALES_A);
    assert.equal(await serverStock(SALES_B), 100);
    app.kill();
  },

  async "Foto yang hilang tidak menahan nota; foto yang gagal karena server dicoba lagi"() {
    await server.reset();
    const app = open(newFile());
    const form = await loadForm(app);
    server.photoMode = "missing";
    assert.equal((await createNote(app, form, 5, { localPhoto: { uri: "file:///hilang.jpg", base64: "Zm90bw==" } })).queued, false);
    server.photoMode = "error-500";
    server.photos = 0;
    assert.equal((await createNote(app, form, 5, { localPhoto: { uri: "file:///nota.jpg", base64: "Zm90bw==" } })).queued, true);
    server.photoMode = "up";
    await drained(app);
    assert.equal(server.photos, 1);
    assert.equal((await one("select count(*)::int n from public.notes")).n, 2);
    app.kill();
  },

  async "Ganti akun di HP yang sama: data akun lama tidak tampil"() {
    await server.reset();
    await server.query("update public.sales_inventory set good_qty = 40 where sales_id = $1", [SALES_B]);
    const app = open(newFile());
    await createNote(app, await loadForm(app), 12);
    assert.equal((await app.notes.fetchNotes({ force: true })).length, 1);
    app.login(SALES_B);
    assert.equal(app.notes.getCachedNotes().length, 0);
    assert.equal((await app.notes.fetchNotes()).length, 0);
    app.login(SALES_A);
    assert.equal((await app.notes.fetchNotes()).length, 1);
    // Request akun lama yang baru selesai setelah ganti akun tidak boleh mengisi layar akun baru.
    const late = app.notes.fetchNotes({ force: true }).catch(() => {});
    app.login(SALES_B);
    await late;
    assert.equal(app.notes.getCachedNotes().length, 0);
    assert.equal((await app.inventory.fetchSalesInventory(SALES_B))[0].goodQty, 40);
    assert.equal((await app.settlements.fetchSettlements(SALES_B)).length, 0);
    app.kill();
  },

  async "Ambil barang, batal ambil, dan batal nota langsung tampil di stok"() {
    await server.reset();
    const app = open(newFile());
    const form = await loadForm(app);
    await app.inventory.fetchStockMovements({ salesId: SALES_A, limit: 120 });
    const { id } = await app.inventory.salesPickupStock({ productId: form.product.id, qty: 5, salesId: SALES_A });
    await wait(100);
    assert.equal(app.inventory.getCachedStockMovements().length, 1);
    assert.equal(stockShown(app), 105);
    await app.inventory.cancelStockMovementSameDay(id, "Salah input", SALES_A);
    assert.equal(stockShown(app), 100);
    assert.ok(app.inventory.getCachedStockMovements()[0].cancelledAt);
    const note = await createNote(app, form, 10);
    await wait(100);
    assert.equal(stockShown(app), 90);
    await app.settlements.cancelNote(note.id, "Salah toko");
    assert.equal(stockShown(app), 100);
    app.kill();
  },

  async "Daftar nota yang lebih panjang tidak memakai daftar pendek yang tersimpan"() {
    await server.reset();
    const app = open(newFile());
    const form = await loadForm(app);
    for (let i = 0; i < 3; i += 1) await createNote(app, form, 1);
    await wait(50);
    await app.notes.fetchNotes({ limit: 1, force: true });
    assert.equal((await app.notes.fetchNotes({ limit: 100 })).length, 3);
    app.kill();
  },

  async "Owner mengubah produk: stok yang baru diambil sales tidak tertimpa dan harga ke toko ikut berubah"() {
    await server.reset();
    const app = open(newFile(), OWNER);
    const [product] = await app.inventory.fetchProducts();
    await server.request(SALES_A, "select sales_pickup_stock(gen_random_uuid(), $1, 200)", [product.id]);
    const edit = { ...product, factoryPrice: 12_000, salesMargin: 3_000 };
    await app.inventory.upsertProduct({ ...edit, stockChange: 0 });
    await app.inventory.upsertProduct({ ...edit, stockChange: 30 });
    await app.inventory.addWarehouseStock(product.id, 20);
    const saved = await one("select warehouse_stock s, store_price p from public.products");
    assert.deepEqual(saved, { s: product.warehouseStock - 150, p: 15_000 });
    await app.inventory.upsertProduct({ ...edit, id: undefined, name: "Kecap 600", stockChange: 70 });
    assert.equal((await app.inventory.fetchProducts()).find((p) => p.name === "Kecap 600").warehouseStock, 70);
    app.kill();
  },

  async "Setiap pembayaran menyimpan fotonya sendiri dan foto retur tidak menggantikan foto nota"() {
    await server.reset();
    const app = open(newFile());
    const photo = { uri: "file:///nota.jpg", base64: "Zm90bw==" };
    const { id } = await createNote(app, await loadForm(app), 15, { localPhoto: photo });
    const item = (await app.notes.fetchNoteDetail(id, { force: true })).items[0];
    const ids = { noteId: id, noteItemId: item.id, salesId: SALES_A, localPhoto: photo };
    await app.notes.recordConsignmentPayment({ ...ids, qtyPaid: 5 });
    await app.notes.recordConsignmentPayment({ ...ids, qtyPaid: 4 });
    await app.notes.recordReturn({ ...ids, qty: 1, reason: "Pecah" });
    const { note, payments, returns } = await app.notes.fetchNoteDetail(id, { force: true });
    assert.equal(new Set(payments.map((p) => p.photoPath)).size, 2);
    assert.ok(payments.some((p) => p.photoPath === note.photoPath));
    assert.notEqual(returns[0].photoPath, note.photoPath);
    app.kill();
  },

  async "Hapus akun dan toko melaporkan hasil yang sebenarnya"() {
    await server.reset();
    const app = open(newFile(), OWNER);
    const [store] = await app.inventory.fetchStores();
    app.login(SALES_A);
    await app.inventory.updateStore({ ...store, name: "Toko Baru" });
    assert.equal((await app.inventory.fetchStores())[0].name, "Toko Baru");
    await createNote(app, await loadForm(app), 1);
    app.login(OWNER);
    await assert.rejects(app.inventory.deleteStore(store.id), /sudah memiliki nota/);
    assert.equal(await app.inventory.removeSalesAccount(SALES_A), "deactivated");
    assert.equal((await app.inventory.fetchActiveSalesAccounts()).find((a) => a.id === SALES_A).isActive, false);
    app.kill();
  },
};

/** Urutan transaksi acak dengan sinyal acak dan aplikasi yang mati sewaktu-waktu. */
async function randomRun(seed) {
  let state = seed;
  const random = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
  const below = (n) => Math.floor(random() * n);
  await server.reset();
  const file = newFile();
  let app = open(file);
  const form = await loadForm(app);
  const expected = { notes: 0, paid: 0, withdrawn: 0, damaged: 0, stock: 100 };
  server.nextMode = () => ["up", "up", "up", "offline", "lost-reply", "error-500"][below(6)];

  for (let step = 0; step < 25; step += 1) {
    const open_ = (await app.notes.fetchNotes().catch(() => app.notes.getCachedNotes())).filter(
      (e) => e.note.lifecycleStatus === "ACTIVE" && !e.items[0].id.startsWith("local:")
    );
    const target = open_[below(open_.length || 1)];
    const remaining = target
      ? target.items[0].qtyInitial - target.items[0].qtyPaid - target.items[0].qtyWithdrawn - target.items[0].qtyDamaged
      : 0;
    const action = below(5);
    const ids = target && { noteId: target.note.id, noteItemId: target.items[0].id, salesId: SALES_A };
    const qty = 1 + below(Math.max(remaining, 1));
    const lastSeq = async () => Math.max(0, ...(await app.readOutbox(SALES_A)).map((e) => e.seq));
    const seqBefore = await lastSeq();
    let work;
    if (action === 0) {
      const amount = 1 + below(8);
      if (stockShown(app) < amount) continue;
      expected.notes += 1;
      expected.stock -= amount;
      work = createNote(app, form, amount);
    } else if (action === 1) {
      expected.stock += 3;
      work = app.inventory.salesPickupStock({ productId: form.product.id, qty: 3, salesId: SALES_A });
    } else if (!target) {
      continue;
    } else if (action === 2) {
      expected.paid += qty;
      work = app.notes.recordConsignmentPayment({ ...ids, qtyPaid: qty });
    } else if (action === 3) {
      expected.withdrawn += qty;
      expected.stock += qty;
      work = app.notes.withdrawConsignmentStock({ ...ids, qty });
    } else {
      expected.damaged += qty;
      work = app.notes.recordReturn({ ...ids, qty, reason: "Pecah" });
    }

    if (random() < 0.2) {
      // Dimatikan segera setelah transaksi masuk SQLite: sebelum, selama, atau sesudah request dikirim.
      work.catch(() => {});
      while ((await lastSeq()) === seqBefore) await wait(0);
      await wait(below(6));
      app.kill();
      app = open(file);
      await Promise.all([app.inventory.fetchProducts(), app.inventory.fetchSalesInventory(SALES_A)]);
      void app.sync.syncAll(SALES_A);
    } else {
      await work;
    }
  }

  server.nextMode = null;
  void app.sync.syncAll(SALES_A);
  assert.equal((await drained(app)).failedOutbox, 0, `seed ${seed}`);
  const actual = await one(`select (select count(*)::int from public.notes) notes,
    coalesce(sum(qty_paid), 0)::int paid, coalesce(sum(qty_withdrawn), 0)::int withdrawn,
    coalesce(sum(qty_damaged), 0)::int damaged from public.note_items`);
  assert.deepEqual({ ...actual, stock: await serverStock() }, expected, `seed ${seed}`);
  const shown = await app.notes.fetchNotes();
  assert.equal(shown.reduce((sum, e) => sum + e.items[0].qtyPaid, 0), expected.paid, `layar, seed ${seed}`);
  assert.equal((await app.inventory.fetchSalesInventory(SALES_A))[0].goodQty, expected.stock, `stok layar, seed ${seed}`);
  app.kill();
}

let failed = 0;
for (const [name, run] of Object.entries(scenarios)) {
  try {
    await run();
    console.log(`PASS: ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL: ${name}\n  ${error.stack.split("\n").slice(0, 6).join("\n  ")}`);
  }
}
const RUNS = Number(process.env.RUNS ?? 60);
try {
  for (let seed = 1; seed <= RUNS; seed += 1) await randomRun(seed * 7919);
  console.log(`PASS: ${RUNS} urutan acak (25 langkah, sinyal acak, aplikasi mati sewaktu-waktu) cocok dengan server`);
} catch (error) {
  failed += 1;
  console.log(`FAIL: uji acak\n  ${error.stack.split("\n").slice(0, 25).join("\n  ")}`);
}
console.warn = warn;
fs.rmSync(temp, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
