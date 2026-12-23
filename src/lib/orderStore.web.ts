import { OrderReceipt } from "@/types/order";
import { OutboxEntry, StoreChange } from "@/types/orderSync";

// Versi web dari orderStore.ts. Pesanan dan outbox disimpan dalam satu key,
// sehingga setiap commit tetap tersimpan sekaligus.
interface WebState {
  orders: OrderReceipt[];
  outbox: OutboxEntry[];
  nextSeq: number;
}

const storageKey = (owner: string) => `mringin_order_store_${owner}`;

function load(owner: string): WebState {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(storageKey(owner));
  return raw ? JSON.parse(raw) : { orders: [], outbox: [], nextSeq: 1 };
}

export async function readOrders(owner: string): Promise<OrderReceipt[]> {
  return load(owner).orders.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export async function readOutbox(owner: string): Promise<OutboxEntry[]> {
  return load(owner).outbox;
}

export async function commit(owner: string, change: StoreChange): Promise<void> {
  const state = load(owner);
  const put = change.putOrders ?? [];
  const replaced = new Set([...put.map((o) => o.orderId), ...(change.removeOrderIds ?? [])]);
  const removedEntries = new Set(change.removeEntries ?? []);
  const newStates = new Map((change.setEntryState ?? []).map((e) => [e.seq, e.state]));

  const orders = [...state.orders.filter((o) => !replaced.has(o.orderId)), ...put];
  const outbox = state.outbox
    .filter((e) => !removedEntries.has(e.seq))
    .map((e) => ({ ...e, state: newStates.get(e.seq) ?? e.state }));
  let nextSeq = state.nextSeq;
  for (const entry of change.enqueue ?? []) {
    outbox.push({ ...entry, seq: nextSeq++, state: "pending" });
  }

  window.localStorage.setItem(storageKey(owner), JSON.stringify({ orders, outbox, nextSeq }));
}
