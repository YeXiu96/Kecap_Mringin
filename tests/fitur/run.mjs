// Uji aturan bisnis dan hak akses memakai supabase_schema.sql asli. Jalankan: npm run test:fitur
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OWNER, SALES_A, SALES_B, startServer } from "../nota/server.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const server = await startServer(process.env.SCHEMA ?? path.join(root, "supabase_schema.sql"));
const INACTIVE = "00000000-0000-4000-8000-0000000000ff";

const one = async (sql, params) => (await server.query(sql, params))[0];
/** Menjalankan perintah sebagai pengguna aplikasi; error dari server dilempar. */
async function as(user, sql, params = []) {
  const { data, error } = await server.request(user, sql, params);
  if (error) throw new Error(error.message);
  return data;
}
const rejected = (work, pattern = /./) => assert.rejects(work, pattern);

let product, store;
async function reset() {
  await server.reset();
  product = (await one("select id from products")).id;
  store = (await one("select id from stores")).id;
  await server.query("insert into auth.users (id, email) values ($1, 'x@uji.test')", [INACTIVE]);
}
async function note(user, type, qty) {
  const id = randomUUID();
  await as(user, "select create_distribution_note($1,$2,$3,null,$4::jsonb)", [
    id, store, type, JSON.stringify([{ product_id: product, qty }]),
  ]);
  return { id, item: (await one("select id from note_items where note_id=$1", [id])).id };
}
const pay = (user, n, qty, id = randomUUID()) =>
  as(user, "select record_consignment_payment($1,$2,$3,$4)", [id, n.id, n.item, qty]);
const withdraw = (user, n, qty, id = randomUUID()) =>
  as(user, "select withdraw_consignment_stock($1,$2,$3,$4)", [n.id, n.item, qty, id]);
const giveBack = (user, n, qty, id = randomUUID()) =>
  as(user, "select record_return($1,$2,$3,$4,'Pecah')", [id, n.id, n.item, qty]);
const cancel = (user, n) => as(user, "select cancel_note($1,'Salah input')", [n.id]);
/** Uang, botol layak, dan botol rusak yang seharusnya diserahkan sales saat ini. */
async function due(user) {
  if (!user) return [0, 0, 0];
  const cash = await one("select coalesce(sum(factory_amount), 0)::int c from note_payments where received_by=$1 and settlement_id is null", [user]);
  const held = await stock(user);
  return [cash.c, held?.good ?? 0, held?.damaged ?? 0];
}
async function settle(user, cash = null) {
  const id = randomUUID();
  await as(user, "select submit_daily_settlement($1,$2,$3,$4)", [id, ...(cash === null ? await due(user) : [cash, 0, 0])]);
  return { id, ...(await one("select expected_cash from settlements where id=$1", [id])) };
}
const confirm = (id, match = true) => as(OWNER, "select confirm_settlement($1,$2)", [id, match]);
const pickup = (user, qty, id = randomUUID()) => as(user, "select sales_pickup_stock($1,$2,$3)", [id, product, qty]);
const summary = async () => (await as(OWNER, "select get_owner_dashboard_summary() s"))[0].s;
const stock = (user) => one("select good_qty good, damaged_qty damaged from sales_inventory where sales_id=$1", [user]);
const state = (n) => one("select color_status color, lifecycle_status life from notes where id=$1", [n.id]);

/** Semua botol harus selalu bisa dilacak: gudang + sales + titipan + terjual + rusak yang sudah diserahkan. */
const bottles = async () =>
  (await one(`select (select sum(warehouse_stock) from products)
    + (select coalesce(sum(good_qty + damaged_qty), 0) from sales_inventory)
    + (select coalesce(sum(i.qty_initial - i.qty_paid - i.qty_withdrawn - i.qty_damaged), 0)
         from note_items i join notes n on n.id = i.note_id where n.lifecycle_status <> 'CANCELLED')
    + (select coalesce(sum(i.qty_paid), 0) from note_items i join notes n on n.id = i.note_id
         where not (n.note_type = 'UPFRONT' and n.lifecycle_status = 'CANCELLED'))
    + (select coalesce(sum(qty), 0) from stock_movements where movement_type = 'SETTLEMENT_RETURN') as total`)).total * 1;

const checks = {
  async "Akun belum aktif dan tanpa login ditolak di semua transaksi"() {
    const n = await note(SALES_A, "CONSIGNMENT", 5);
    for (const user of [null, INACTIVE]) {
      await rejected(note(user, "CONSIGNMENT", 1));
      await rejected(pay(user, n, 1));
      await rejected(withdraw(user, n, 1));
      await rejected(giveBack(user, n, 1));
      await rejected(cancel(user, n));
      await rejected(pickup(user, 1));
      await rejected(settle(user));
      assert.equal((await as(user, "select id from notes").catch(() => [])).length, 0);
      assert.equal((await as(user, "select id from products").catch(() => [])).length, 0);
    }
  },
  async "Sales tidak bisa melihat atau mengubah nota sales lain"() {
    const n = await note(SALES_A, "CONSIGNMENT", 5);
    assert.equal((await as(SALES_B, "select id from notes")).length, 0);
    for (const act of [pay, withdraw, giveBack]) await rejected(act(SALES_B, n, 1));
    await rejected(cancel(SALES_B, n));
  },
  async "Sales tidak bisa memakai fungsi owner"() {
    const s = await settle(SALES_A);
    await rejected(as(SALES_A, "select confirm_settlement($1,true)", [s.id]));
    await rejected(as(SALES_A, "select warehouse_to_sales($1,$2,5)", [SALES_A, product]));
    await rejected(as(SALES_A, "select owner_set_account_status($1,false)", [SALES_B]));
    await rejected(as(SALES_A, "select get_owner_dashboard_summary()"));
    const n = await note(SALES_A, "CONSIGNMENT", 5);
    await rejected(as(SALES_A, "select handover_note_assignment($1,$2)", [n.id, SALES_B]));
  },
  async "Sales tidak bisa mengubah tabel secara langsung"() {
    const n = await note(SALES_A, "CONSIGNMENT", 5);
    const tries = [
      ["insert into notes (id,store_id,creator_sales_id,assigned_sales_id,note_type,color_status) values ($1,$2,$3,$3,'CONSIGNMENT','WHITE')", [randomUUID(), store, SALES_A]],
      ["update notes set color_status='WHITE' where id=$1", [n.id]],
      ["update notes set assigned_sales_id=$2 where id=$1", [n.id, SALES_B]],
      ["update note_items set qty_paid=5 where id=$1", [n.item]],
      ["update sales_inventory set good_qty=999 where sales_id=$1", [SALES_A]],
      ["update products set warehouse_stock=0 where id=$1", [product]],
      ["update profiles set role='owner' where id=$1", [SALES_A]],
      ["delete from notes where id=$1", [n.id]],
    ];
    const snapshot = () => server.query(`select (select json_agg(t order by id) from notes t) a, (select json_agg(t) from note_items t) b,
      (select json_agg(t order by sales_id) from sales_inventory t) c, (select json_agg(t) from products t) d, (select json_agg(t order by id) from profiles t) e`);
    const before = await snapshot();
    const passed = [];
    for (const [sql, params] of tries) {
      await as(SALES_A, sql, params).catch(() => {});
      if (JSON.stringify(await snapshot()) !== JSON.stringify(before)) passed.push(sql.slice(0, 60));
      if (passed.length) break;
    }
    assert.deepEqual(passed, []);
  },
  async "Owner tidak bisa mengubah status nota tanpa transaksi"() {
    const n = await note(SALES_A, "CONSIGNMENT", 5);
    const set = (color, life) => as(OWNER, "update notes set color_status=$2, lifecycle_status=$3 where id=$1", [n.id, color, life]).catch(() => {});
    await set("WHITE", "COMPLETED");
    assert.deepEqual(await state(n), { color: "RED", life: "ACTIVE" });
    await cancel(OWNER, n);
    await set("RED", "ACTIVE");
    assert.equal((await state(n)).life, "CANCELLED");
  },
  async "Jumlah nol, minus, kosong, dan melebihi stok ditolak"() {
    const n = await note(SALES_A, "CONSIGNMENT", 5);
    for (const qty of [0, -1, null, 6, 2_000_000_000]) {
      await rejected(pay(SALES_A, n, qty));
      await rejected(withdraw(SALES_A, n, qty));
      await rejected(giveBack(SALES_A, n, qty));
    }
    for (const qty of [0, -1, 96, 2_000_000_000]) await rejected(note(SALES_A, "UPFRONT", qty));
    for (const qty of [0, -1, null, 1001]) await rejected(pickup(SALES_A, qty));
    await rejected(as(SALES_A, "select create_distribution_note($1,$2,'CONSIGNMENT',null,'[]'::jsonb)", [randomUUID(), store]));
    await rejected(as(SALES_A, "select cancel_note($1,'  ')", [n.id]));
  },
  async "Nota ditolak tidak meninggalkan sisa apa pun"() {
    const items = JSON.stringify([{ product_id: product, qty: 60 }, { product_id: product, qty: 60 }]);
    await rejected(as(SALES_A, "select create_distribution_note($1,$2,'CONSIGNMENT',null,$3::jsonb)", [randomUUID(), store, items]));
    assert.equal((await stock(SALES_A)).good, 100);
    assert.equal((await one("select count(*)::int c from notes")).c, 0);
  },
  async "Kiriman ulang dengan ID sama tidak menghitung dua kali"() {
    const n = await note(SALES_A, "CONSIGNMENT", 10);
    const [a, b, c, d] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    for (let i = 0; i < 3; i += 1) {
      await pay(SALES_A, n, 2, a);
      await withdraw(SALES_A, n, 3, b);
      await giveBack(SALES_A, n, 1, c);
      await pickup(SALES_A, 4, d);
    }
    const it = await one("select qty_paid p, qty_withdrawn w, qty_damaged d from note_items");
    assert.deepEqual(it, { p: 2, w: 3, d: 1 });
    assert.deepEqual(await stock(SALES_A), { good: 97, damaged: 1 });
  },
  async "Alur titip: merah, putih setelah bayar, selesai setelah sisa ditarik"() {
    const n = await note(SALES_A, "CONSIGNMENT", 15);
    assert.deepEqual(await state(n), { color: "RED", life: "ACTIVE" });
    await pay(SALES_A, n, 10);
    assert.deepEqual(await state(n), { color: "WHITE", life: "ACTIVE" });
    await withdraw(SALES_A, n, 5);
    assert.deepEqual(await state(n), { color: "WHITE", life: "COMPLETED" });
    await rejected(pay(SALES_A, n, 1));
  },
  async "Retur nota bayar di awal tidak bisa melebihi jumlah yang dibeli"() {
    const n = await note(SALES_A, "UPFRONT", 5);
    await giveBack(SALES_A, n, 3);
    await rejected(giveBack(SALES_A, n, 3));
  },
  async "Membatalkan nota titip mengembalikan sisa ke stok sales"() {
    const n = await note(SALES_A, "CONSIGNMENT", 15);
    const before = await bottles();
    await cancel(SALES_A, n);
    assert.equal((await stock(SALES_A)).good, 100);
    assert.equal(await bottles(), before);
  },
  async "Membatalkan nota bayar di awal mengembalikan botol dan uangnya tidak ditagih"() {
    const before = await bottles();
    const n = await note(SALES_A, "UPFRONT", 10);
    await cancel(OWNER, n);
    assert.equal((await stock(SALES_A)).good, 100, "stok sales");
    assert.equal(await bottles(), before, "jumlah botol");
    assert.equal((await settle(SALES_A)).expected_cash, 0, "uang yang ditagih");
  },
  async "Uang belum disetor di dashboard sama dengan yang ditagih ke sales"() {
    const n = await note(SALES_A, "CONSIGNMENT", 15);
    await pay(SALES_A, n, 10);
    await cancel(OWNER, n);
    const shown = Number((await summary()).unsettledCash);
    assert.equal(shown, (await settle(SALES_A)).expected_cash);
  },
  async "Owner tidak mencatat transaksi nota atas namanya sendiri"() {
    const n = await note(SALES_A, "CONSIGNMENT", 15);
    await pay(OWNER, n, 5).catch(() => {});
    await withdraw(OWNER, n, 5).catch(() => {});
    await giveBack(OWNER, n, 1).catch(() => {});
    assert.equal((await one("select count(*)::int c from note_payments where received_by=$1", [OWNER])).c, 0, "pembayaran tak pernah bisa disetor");
    assert.equal((await one("select count(*)::int c from sales_inventory where sales_id=$1 and good_qty+damaged_qty>0", [OWNER])).c, 0, "botol masuk stok owner");
  },
  async "Setoran yang sudah dikonfirmasi tidak bisa diproses ulang"() {
    const s = await settle(SALES_A);
    await confirm(s.id);
    const n = await note(SALES_A, "CONSIGNMENT", 5);
    await giveBack(SALES_A, n, 2);
    await confirm(s.id).catch(() => {});
    assert.equal((await stock(SALES_A)).damaged, 2, "barang rusak baru ikut terhapus");
  },
  async "Setoran yang angkanya berbeda tidak bisa dikonfirmasi cocok, dan bisa dikoreksi setelah lunas"() {
    const n = await note(SALES_A, "CONSIGNMENT", 10);
    await pay(SALES_A, n, 2);
    await giveBack(SALES_A, n, 3);
    const s = await settle(SALES_A, 1);
    await rejected(confirm(s.id));
    const correct = (match, cash) =>
      as(OWNER, "select confirm_settlement($1,$2,'Uang kurang',$3,90,3)", [s.id, match, cash]);
    await correct(false, 10_000);
    assert.equal((await stock(SALES_A)).damaged, 3);
    await correct(true, 16_000);
    await correct(false, 12_000);
    await correct(true, 16_000);
    const returned = await one("select sum(qty)::int q from stock_movements where movement_type='SETTLEMENT_RETURN'");
    assert.equal(returned.q, 3);
  },
  async "Pendaftar tidak bisa menjadikan dirinya owner atau mengaktifkan akunnya"() {
    const id = randomUUID();
    await server.query("insert into auth.users (id, email, raw_user_meta_data) values ($1,'y@uji.test',$2::jsonb)", [
      id, JSON.stringify({ full_name: "Y", role: "owner", is_active: true }),
    ]);
    await as(id, "update profiles set is_active=true where id=$1", [id]).catch(() => {});
    await as(id, "update profiles set role='owner' where id=$1", [id]).catch(() => {});
    assert.deepEqual(await one("select role, is_active from profiles where id=$1", [id]), { role: "sales", is_active: false });
    await as(OWNER, "update profiles set full_name='Yanto' where id=$1", [id]);
    assert.equal((await one("select full_name n from profiles where id=$1", [id])).n, "Yanto");
  },
  async "Toko hanya bisa diubah dan dihapus oleh akun aktif"() {
    const id = randomUUID();
    await as(SALES_A, "insert into stores (id,name,address,phone,created_by) values ($1,'Toko A','-','-',$2)", [id, SALES_A]);
    const rename = async (user) => (await as(user, "update stores set name='Baru' where id=$1 returning id", [id])).length;
    assert.deepEqual([await rename(INACTIVE), await rename(SALES_A), await rename(OWNER)], [0, 1, 1]);
    assert.equal((await as(INACTIVE, "delete from stores where id=$1 returning id", [id])).length, 0);
    assert.equal((await as(SALES_A, "delete from stores where id=$1 returning id", [id])).length, 1);
  },
  async "Botol rusak yang dicatat setelah setoran dikirim tidak ikut hilang"() {
    const n = await note(SALES_A, "CONSIGNMENT", 10);
    await giveBack(SALES_A, n, 3);
    const id = randomUUID();
    await as(SALES_A, "select submit_daily_settlement($1,0,90,3)", [id]);
    await giveBack(SALES_A, n, 2);
    await confirm(id);
    assert.equal((await stock(SALES_A)).damaged, 2);
  },
  async "Setoran tidak menghitung pembayaran dua kali"() {
    const n = await note(SALES_A, "CONSIGNMENT", 10);
    await pay(SALES_A, n, 4);
    assert.equal((await settle(SALES_A)).expected_cash, 32_000);
    assert.equal((await settle(SALES_A)).expected_cash, 0);
  },
  async "Penjualan setelah pindah tugas hanya dihitung ke sales yang menerima uang"() {
    const n = await note(SALES_A, "CONSIGNMENT", 10);
    await as(OWNER, "select handover_note_assignment($1,$2)", [n.id, SALES_B]);
    await pay(SALES_B, n, 4);
    const perf = Object.fromEntries((await summary()).salesPerformance.map((p) => [p.id, p.bottles]));
    assert.deepEqual([perf[SALES_A], perf[SALES_B]], [0, 4]);
  },
  async "Pindah tugas ke akun nonaktif atau ke owner ditolak"() {
    const n = await note(SALES_A, "CONSIGNMENT", 10);
    for (const id of [INACTIVE, OWNER]) await rejected(as(OWNER, "select handover_note_assignment($1,$2)", [n.id, id]));
  },
  async "Harga baru tidak mengubah nota lama"() {
    const n = await note(SALES_A, "CONSIGNMENT", 10);
    await as(OWNER, "update products set factory_price=9999, store_price=20000 where id=$1", [product]);
    await pay(SALES_A, n, 1);
    assert.deepEqual(await one("select amount_received a, factory_amount f from note_payments"), { a: 9500, f: 8000 });
  },
  async "Owner menambah stok gudang tanpa menimpa pengambilan sales"() {
    await pickup(SALES_A, 200);
    await as(OWNER, "select adjust_warehouse_stock($1,50)", [product]);
    assert.equal((await one("select warehouse_stock s from products")).s, 850);
    await rejected(as(OWNER, "select adjust_warehouse_stock($1,-851)", [product]));
    await rejected(as(SALES_A, "select adjust_warehouse_stock($1,5)", [product]));
  },
  async "Hapus akun: yang kosong terhapus, yang punya riwayat dinonaktifkan"() {
    const remove = (id, user = OWNER) => as(user, "select owner_delete_sales_account($1) r", [id]).then(([row]) => row.r);
    await rejected(remove(SALES_B, SALES_A));
    await rejected(remove(OWNER));
    assert.equal(await remove(INACTIVE), "deleted");
    assert.equal((await one("select count(*)::int c from auth.users where id=$1", [INACTIVE])).c, 0);
    await pickup(SALES_A, 1);
    assert.equal(await remove(SALES_A), "deactivated");
    assert.equal((await one("select is_active a from profiles where id=$1", [SALES_A])).a, false);
  },
  async "Hapus toko: toko yang punya nota ditolak"() {
    const remove = (user) => as(user, "delete from stores where id=$1 returning id", [store]);
    const n = await note(SALES_A, "CONSIGNMENT", 1);
    await rejected(remove(OWNER));
    await server.query("delete from stock_movements");
    await server.query("delete from notes where id=$1", [n.id]);
    assert.equal((await remove(OWNER)).length, 1);
  },
  async "Batal ambil barang hanya sekali dan ditolak bila stok sudah terpakai"() {
    const id = randomUUID();
    await pickup(SALES_A, 10, id);
    await rejected(as(SALES_B, "select cancel_stock_movement_same_day($1)", [id]));
    await as(SALES_A, "select cancel_stock_movement_same_day($1)", [id]);
    await rejected(as(SALES_A, "select cancel_stock_movement_same_day($1)", [id]));
    const used = randomUUID();
    await pickup(SALES_A, 10, used);
    await note(SALES_A, "CONSIGNMENT", 105);
    await rejected(as(SALES_A, "select cancel_stock_movement_same_day($1)", [used]));
  },
};

/** Ribuan transaksi acak dari owner dan dua sales; botol dan uang harus selalu cocok. */
async function randomRun(seed, steps) {
  let value = seed;
  const below = (n) => ((value = (value * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648 * n) | 0;
  await reset();
  const total = await bottles();
  const notes = [], moves = [], settlements = [], log = [];
  for (let i = 0; i < steps; i += 1) {
    const user = [SALES_A, SALES_B, OWNER][below(8) % 3];
    const n = notes[below(notes.length || 1)];
    const qty = 1 + below(9);
    const kind = below(10);
    const id = randomUUID();
    const work = [
      async () => notes.push(await note(user, below(3) ? "CONSIGNMENT" : "UPFRONT", qty)),
      async () => n && pay(user, n, qty),
      async () => n && withdraw(user, n, qty),
      async () => n && giveBack(user, n, qty),
      async () => n && below(3) === 0 && cancel(user, n),
      async () => { await pickup(user, qty, id); moves.push(id); },
      async () => { await as(user, "select sales_return_to_warehouse($1,$2,$3)", [id, product, qty]); moves.push(id); },
      async () => moves.length && as(user, "select cancel_stock_movement_same_day($1)", [moves[below(moves.length)]]),
      async () => { if (below(2)) settlements.push((await settle(user)).id); else if (settlements.length) await confirm(settlements[below(settlements.length)], Boolean(below(3))); },
      async () => (below(2) ? n && as(OWNER, "select handover_note_assignment($1,$2)", [n.id, [SALES_A, SALES_B][below(2)]]) : as(OWNER, "select warehouse_to_sales($1,$2,$3)", [[SALES_A, SALES_B][below(2)], product, qty])),
    ][kind];
    const names = ["nota", "bayar", "tarik", "retur", "batal", "ambil", "kembali", "batal-ambil", "setoran", "pindah/serah"];
    const ok = await work().then(() => true, () => false);
    if (ok) log.push(`${names[kind]}:${user === OWNER ? "owner" : user === SALES_A ? "A" : "B"}:${qty}`);
    assert.equal(await bottles(), total, `botol tidak cocok, seed ${seed}, akhir: ${log.slice(-4).join(" ")}`);
  }
  const money = await one(`select
    (select coalesce(sum(expected_cash),0)::int from settlements) settled,
    (select coalesce(sum(factory_amount),0)::int from note_payments where settlement_id is not null) linked,
    (select count(*)::int from note_payments where amount_received <> factory_amount + sales_amount) mismatch,
    (select coalesce(sum(factory_amount),0)::int from note_payments where settlement_id is null) open`);
  assert.equal(money.settled, money.linked, `uang setoran, seed ${seed}`);
  assert.equal(money.mismatch, 0);
  assert.equal(Number((await summary()).unsettledCash), money.open, `dashboard, seed ${seed}`);
}

let failed = 0;
const run = async (name, work) => {
  try {
    await work();
    console.log(`PASS: ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL: ${name}\n  ${error.message.split("\n").filter(Boolean).slice(0, 6).join("\n  ")}`);
  }
};
for (const [name, check] of Object.entries(checks)) {
  await reset();
  await run(name, check);
}
const RUNS = Number(process.env.RUNS ?? 20);
await run(`${RUNS} urutan acak (100 transaksi, owner dan dua sales): botol dan uang selalu cocok`, async () => {
  for (let seed = 1; seed <= RUNS; seed += 1) await randomRun(seed * 7919, 100);
});
process.exit(failed ? 1 : 0);
