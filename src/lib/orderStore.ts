import * as SQLite from "expo-sqlite";
import { OrderReceipt } from "@/types/order";
import { OutboxChange, OutboxEntry, StoreChange } from "@/types/orderSync";

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS orders (
    owner TEXT NOT NULL,
    order_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (owner, order_id)
  );
  CREATE TABLE IF NOT EXISTS outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    owner TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending',
    change TEXT NOT NULL
  );
`;

let database: Promise<SQLite.SQLiteDatabase> | null = null;

function openDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!database) {
    database = (async () => {
      const db = await SQLite.openDatabaseAsync("mringin_orders.db");
      await db.execAsync(SCHEMA);
      return db;
    })();
    database.catch(() => {
      database = null;
    });
  }
  return database;
}

export async function readOrders(owner: string): Promise<OrderReceipt[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ data: string }>(
    "SELECT data FROM orders WHERE owner = ? ORDER BY created_at DESC",
    [owner]
  );
  return rows.map((row) => JSON.parse(row.data));
}

export async function readOutbox(owner: string): Promise<OutboxEntry[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ seq: number; state: OutboxEntry["state"]; change: string }>(
    "SELECT seq, state, change FROM outbox WHERE owner = ? ORDER BY seq",
    [owner]
  );
  return rows.map((row) => ({ ...(JSON.parse(row.change) as OutboxChange), seq: row.seq, state: row.state }));
}

export async function commit(owner: string, change: StoreChange): Promise<void> {
  const db = await openDatabase();
  await db.withTransactionAsync(async () => {
    for (const order of change.putOrders ?? []) {
      await db.runAsync(
        "INSERT OR REPLACE INTO orders (owner, order_id, created_at, data) VALUES (?, ?, ?, ?)",
        [owner, order.orderId, order.createdAt ?? "", JSON.stringify(order)]
      );
    }
    for (const orderId of change.removeOrderIds ?? []) {
      await db.runAsync("DELETE FROM orders WHERE owner = ? AND order_id = ?", [owner, orderId]);
    }
    for (const entry of change.enqueue ?? []) {
      await db.runAsync("INSERT INTO outbox (owner, change) VALUES (?, ?)", [owner, JSON.stringify(entry)]);
    }
    for (const seq of change.removeEntries ?? []) {
      await db.runAsync("DELETE FROM outbox WHERE seq = ?", [seq]);
    }
    for (const { seq, state } of change.setEntryState ?? []) {
      await db.runAsync("UPDATE outbox SET state = ? WHERE seq = ?", [state, seq]);
    }
  });
}
