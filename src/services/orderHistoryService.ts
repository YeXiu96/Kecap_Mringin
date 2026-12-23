import { commit, readOrders, readOutbox } from "@/lib/orderStore";
import { ExpoSecureStoreAdapter } from "@/lib/secureStorage";
import { supabase } from "@/lib/supabase";
import { OrderReceipt } from "@/types/order";
import { OrderRow, OutboxChange, OutboxEntry } from "@/types/orderSync";

/**
 * Riwayat pesanan offline-first.
 *
 * Setiap perubahan ditulis ke penyimpanan lokal bersama catatan outbox dalam satu transaksi,
 * lalu dikirim ke Supabase sesuai urutan. Catatan baru dihapus setelah server mengonfirmasi.
 */

const REQUEST_TIMEOUT_MS = 10_000;
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 60_000;
// Batas baris per permintaan Supabase. Jika penuh, daftar server mungkin terpotong.
const PULL_LIMIT = 1000;

function getOwner(userId?: string | null): string {
  return userId ? userId.replace(/[^a-zA-Z0-9_-]/g, "_") : "guest";
}

// ----------------------------------------------------------------------------
// Penyimpanan lokal
// ----------------------------------------------------------------------------

let storeQueue: Promise<unknown> = Promise.resolve();

/** Menjalankan operasi lokal satu per satu, supaya baca-lalu-tulis tidak saling menimpa. */
function withStore<T>(userId: string | null | undefined, task: (owner: string) => Promise<T>): Promise<T> {
  const owner = getOwner(userId);
  const result = storeQueue.then(async () => {
    await importLegacyOrders(owner, userId);
    return task(owner);
  });
  storeQueue = result.catch(() => {});
  return result;
}

const legacyImported = new Set<string>();

/** Memindahkan riwayat lama dari SecureStore, sekaligus mengantrekannya karena bisa saja belum terkirim. */
async function importLegacyOrders(owner: string, userId?: string | null): Promise<void> {
  if (legacyImported.has(owner)) return;
  const legacyKey = `mringin_orders_${owner}`;
  const raw = await ExpoSecureStoreAdapter.getItem(legacyKey);
  if (raw) {
    const orders = parseLegacyOrders(raw);
    await commit(owner, {
      putOrders: orders,
      enqueue: userId ? orders.map((o) => insertChange(o, userId)) : [],
    });
    await ExpoSecureStoreAdapter.removeItem(legacyKey);
  }
  legacyImported.add(owner);
}

function parseLegacyOrders(raw: string): OrderReceipt[] {
  try {
    const orders: OrderReceipt[] = JSON.parse(raw);
    return orders.map((o) => ({ ...o, createdAt: o.createdAt ?? new Date().toISOString() }));
  } catch (err) {
    console.warn("Riwayat pesanan lama rusak dan dilewati:", err);
    return [];
  }
}

function insertChange(order: OrderReceipt, userId: string): OutboxChange {
  const row: OrderRow = {
    order_id: order.orderId,
    user_id: userId,
    product_name: order.productName,
    quantity: order.quantity,
    subtotal: order.subtotal,
    discount_amount: order.discountAmount,
    final_price: order.finalPrice,
    status: order.status,
    created_at: order.createdAt ?? new Date().toISOString(),
  };
  return { kind: "INSERT", orderId: order.orderId, row };
}

const listeners = new Set<() => void>();

/** Memberi tahu layar setiap kali data pesanan lokal berubah. */
export function subscribeOrders(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

// ----------------------------------------------------------------------------
// Operasi yang dipakai layar
// ----------------------------------------------------------------------------

/** Membaca pesanan dari perangkat tanpa menunggu jaringan. */
export function getLocalOrders(userId?: string | null): Promise<OrderReceipt[]> {
  return withStore(userId, async (owner) => {
    const [orders, outbox] = [await readOrders(owner), await readOutbox(owner)];
    const syncState = new Map<string, OutboxEntry["state"]>();
    for (const entry of outbox) {
      if (syncState.get(entry.orderId) !== "failed") syncState.set(entry.orderId, entry.state);
    }
    return orders.map((o) => ({ ...o, syncState: syncState.get(o.orderId) }));
  });
}

/** Menyinkronkan lebih dulu jika bisa, lalu mengembalikan data lokal. */
export async function getOrderHistory(userId?: string | null): Promise<OrderReceipt[]> {
  await syncOrders(userId);
  return getLocalOrders(userId);
}

export async function saveOrder(receipt: OrderReceipt, userId?: string | null): Promise<void> {
  const order: OrderReceipt = {
    ...receipt,
    userId: userId || undefined,
    createdAt: receipt.createdAt || new Date().toISOString(),
  };
  await withStore(userId, (owner) =>
    commit(owner, { putOrders: [order], enqueue: userId ? [insertChange(order, userId)] : [] })
  );
  afterLocalChange(userId);
}

export async function updateOrderStatus(
  orderId: string,
  newStatus: "CONFIRMED" | "COMPLETED" | "CANCELLED",
  userId?: string | null,
  notes?: string
): Promise<void> {
  await withStore(userId, async (owner) => {
    const order = (await readOrders(owner)).find((o) => o.orderId === orderId);
    if (!order) return;
    await commit(owner, {
      putOrders: [{ ...order, status: newStatus, notes: notes ?? order.notes }],
      enqueue: userId ? [{ kind: "UPDATE", orderId, status: newStatus }] : [],
    });
  });
  afterLocalChange(userId);
}

export async function deleteOrder(orderId: string, userId?: string | null): Promise<OrderReceipt | null> {
  const deleted = await withStore(userId, async (owner) => {
    const order = (await readOrders(owner)).find((o) => o.orderId === orderId) ?? null;
    const rejected = (await readOutbox(owner)).filter((e) => e.orderId === orderId && e.state === "failed");
    await commit(owner, {
      removeOrderIds: [orderId],
      removeEntries: rejected.map((e) => e.seq),
      enqueue: userId ? [{ kind: "DELETE", orderId }] : [],
    });
    return order;
  });
  afterLocalChange(userId);
  return deleted;
}

function afterLocalChange(userId?: string | null): void {
  notify();
  void syncOrders(userId);
}

// ----------------------------------------------------------------------------
// Sinkronisasi
// ----------------------------------------------------------------------------

/** `offline`: coba lagi nanti. `signed-out`: tidak ada sesi yang cocok, jangan mencoba lagi. */
export type SyncResult = "synced" | "offline" | "signed-out";

let activeSync: { userId: string; promise: Promise<SyncResult>; rerun: boolean } | null = null;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryDelay = RETRY_MIN_MS;

/** Mengirim outbox lalu mengambil data server. Aman dipanggil berkali-kali; hanya satu proses yang berjalan. */
export async function syncOrders(
  userId?: string | null,
  options: { retryFailed?: boolean } = {}
): Promise<SyncResult> {
  if (!userId) return "signed-out";

  if (options.retryFailed) {
    await withStore(userId, async (owner) => {
      const failed = (await readOutbox(owner)).filter((e) => e.state === "failed");
      if (failed.length > 0) {
        await commit(owner, { setEntryState: failed.map((e) => ({ seq: e.seq, state: "pending" })) });
      }
    });
  }

  while (activeSync) {
    if (activeSync.userId === userId) {
      activeSync.rerun = true;
      return activeSync.promise;
    }
    await activeSync.promise;
  }

  const current = { userId, rerun: false, promise: Promise.resolve<SyncResult>("offline") };
  current.promise = (async () => {
    let result: SyncResult;
    do {
      current.rerun = false;
      result = await runSync(userId).catch((err): SyncResult => {
        console.warn("Sinkronisasi pesanan gagal:", err);
        return "offline";
      });
      // Jaringan bisa pulih saat percobaan ini sedang gagal, jadi permintaan baru tetap dijalankan.
    } while (current.rerun && result !== "signed-out");
    if (activeSync === current) activeSync = null;
    await scheduleRetry(userId, result);
    return result;
  })();
  activeSync = current;
  return current.promise;
}

async function scheduleRetry(userId: string, result: SyncResult): Promise<void> {
  clearTimeout(retryTimer);
  if (result !== "offline") {
    retryDelay = RETRY_MIN_MS;
    return;
  }
  const outbox = await withStore(userId, readOutbox);
  if (!outbox.some((e) => e.state === "pending")) return;
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => void syncOrders(userId), retryDelay);
  retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS);
}

async function runSync(userId: string): Promise<SyncResult> {
  // Tanpa identitas, RLS menjawab "0 baris" tanpa error dan perubahan akan dianggap terkirim.
  // Karena itu token dikunci di setiap permintaan, supaya logout di tengah proses tidak berpengaruh.
  const { data, error } = await supabase.auth.getSession();
  if (error) return "offline";
  if (data.session?.user.id !== userId) return "signed-out";
  const authorization = `Bearer ${data.session.access_token}`;

  for (;;) {
    const entry = (await withStore(userId, readOutbox)).find((e) => e.state === "pending");
    if (!entry) break;
    const outcome = await sendEntry(entry, userId, authorization);
    if (outcome === "retry") return "offline";
    await withStore(userId, (owner) =>
      commit(
        owner,
        outcome === "done" ? { removeEntries: [entry.seq] } : { setEntryState: [{ seq: entry.seq, state: "failed" }] }
      )
    );
    notify();
  }

  return pullOrders(userId, authorization);
}

/** Setiap jenis perubahan aman dikirim ulang, jadi jawaban server yang hilang tidak menggandakan pesanan. */
async function sendEntry(
  entry: OutboxEntry,
  userId: string,
  authorization: string
): Promise<"done" | "retry" | "rejected"> {
  const { error, status } = await withTimeout((signal) => {
    const orders = supabase.from("orders");
    switch (entry.kind) {
      case "INSERT":
        return orders
          .upsert(entry.row, { onConflict: "order_id", ignoreDuplicates: true })
          .setHeader("Authorization", authorization)
          .abortSignal(signal);
      case "UPDATE":
        return orders
          .update({ status: entry.status })
          .eq("order_id", entry.orderId)
          .eq("user_id", userId)
          .setHeader("Authorization", authorization)
          .abortSignal(signal);
      case "DELETE":
        return orders
          .delete()
          .eq("order_id", entry.orderId)
          .eq("user_id", userId)
          .setHeader("Authorization", authorization)
          .abortSignal(signal);
    }
  });
  if (!error) return "done";
  const temporary = !status || status === 401 || status === 408 || status === 429 || status >= 500;
  if (temporary) return "retry";
  console.warn(`Perubahan pesanan ${entry.kind} ditolak server:`, error.message);
  return "rejected";
}

async function pullOrders(userId: string, authorization: string): Promise<SyncResult> {
  const { data, error } = await withTimeout((signal) =>
    supabase
      .from("orders")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(PULL_LIMIT)
      .setHeader("Authorization", authorization)
      .abortSignal(signal)
  );
  if (error || !data) return "offline";

  await withStore(userId, async (owner) => {
    const local = new Map((await readOrders(owner)).map((o) => [o.orderId, o]));
    // Pesanan dengan perubahan yang belum terkirim tidak boleh ditimpa data server.
    const unsent = new Set((await readOutbox(owner)).map((e) => e.orderId));
    const serverIds = new Set(data.map((row) => row.order_id));
    const listIsComplete = data.length < PULL_LIMIT;

    await commit(owner, {
      putOrders: data
        .filter((row) => !unsent.has(row.order_id))
        .map((row) => ({ ...local.get(row.order_id), ...toReceipt(row) })),
      removeOrderIds: listIsComplete
        ? [...local.keys()].filter((id) => !serverIds.has(id) && !unsent.has(id))
        : [],
    });
  });
  notify();
  return "synced";
}

function toReceipt(row: OrderRow): OrderReceipt {
  return {
    orderId: row.order_id,
    userId: row.user_id,
    productName: row.product_name,
    quantity: row.quantity,
    remainingStock: 0,
    subtotal: row.subtotal,
    discountAmount: row.discount_amount || 0,
    finalPrice: row.final_price,
    status: row.status || "CONFIRMED",
    timestamp: new Date(row.created_at).toLocaleTimeString("id-ID"),
    // Postgres mengembalikan "+00:00"; disamakan agar urutan di penyimpanan lokal konsisten.
    createdAt: new Date(row.created_at).toISOString(),
  };
}

async function withTimeout<T>(request: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await request(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}
