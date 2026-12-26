import * as SQLite from "expo-sqlite";
import type { OperationContext } from "@/types/sync";

export const CURRENT_SCHEMA_VERSION = 3;

/** "sent" disimpan sementara, karena salinan data server di HP mungkin belum memuatnya. */
export type QueueState = "pending" | "failed" | "sent";
export type MediaQueueState = "pending" | "uploaded" | "failed";

export type OutboxOpKind =
  | "SALES_PICKUP"
  | "SALES_RETURN_WAREHOUSE"
  | "CREATE_NOTE"
  | "RECORD_PAYMENT"
  | "WITHDRAW_CONSIGNMENT"
  | "RECORD_RETURN"
  | "SUBMIT_SETTLEMENT";

export interface OutboxRecord {
  seq: number;
  owner: string;
  opKind: OutboxOpKind;
  entityId: string;
  payload: Record<string, unknown>;
  context?: OperationContext;
  state: QueueState;
  errorMessage?: string;
  createdAt: string;
}

export interface NewOutboxEntry {
  opKind: OutboxOpKind;
  entityId: string;
  payload: Record<string, unknown>;
  context?: OperationContext;
}

export interface MediaQueueRecord {
  id: string;
  owner: string;
  localUri: string;
  base64?: string;
  folder: "notes" | "payments" | "returns";
  remotePath: string;
  state: MediaQueueState;
  createdAt: string;
}

let database: Promise<SQLite.SQLiteDatabase> | null = null;

async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync("PRAGMA journal_mode = WAL;");
  const versionRow = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version;");
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion < 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS kv_cache (
          owner TEXT NOT NULL,
          cache_key TEXT NOT NULL,
          data TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (owner, cache_key)
        );
        CREATE TABLE IF NOT EXISTS outbox (
          seq INTEGER PRIMARY KEY AUTOINCREMENT,
          owner TEXT NOT NULL,
          op_kind TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          payload TEXT NOT NULL,
          state TEXT NOT NULL DEFAULT 'pending',
          error_message TEXT,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS media_queue (
          id TEXT PRIMARY KEY,
          owner TEXT NOT NULL,
          local_uri TEXT NOT NULL,
          folder TEXT NOT NULL,
          remote_path TEXT NOT NULL,
          state TEXT NOT NULL DEFAULT 'pending',
          created_at TEXT NOT NULL
        );
      `);
      await db.execAsync("PRAGMA user_version = 1;");
    });
  }

  if (currentVersion < 2) {
    await db.withTransactionAsync(async () => {
      await db.execAsync("ALTER TABLE outbox ADD COLUMN context TEXT;");
      // Format salinan data berubah; isinya diambil ulang dari server.
      await db.execAsync("DELETE FROM kv_cache;");
      await db.execAsync("PRAGMA user_version = 2;");
    });
  }

  if (currentVersion < 3) {
    await db.withTransactionAsync(async () => {
      await db.execAsync("ALTER TABLE media_queue ADD COLUMN base64 TEXT;");
      await db.execAsync("PRAGMA user_version = 3;");
    });
  }
}

function openDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!database) {
    database = (async () => {
      const db = await SQLite.openDatabaseAsync("mringin_sales.db");
      await runMigrations(db);
      return db;
    })();
    database.catch(() => {
      database = null;
    });
  }
  return database;
}

export async function getSchemaVersion(): Promise<number> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version;");
  return row?.user_version ?? 0;
}

export async function writeCache<T>(owner: string, key: string, data: T): Promise<void> {
  const db = await openDatabase();
  await db.runAsync(
    "INSERT OR REPLACE INTO kv_cache (owner, cache_key, data, updated_at) VALUES (?, ?, ?, ?)",
    [owner, key, JSON.stringify(data), new Date().toISOString()]
  );
}

export async function readCache<T>(owner: string, key: string): Promise<T | null> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ data: string }>(
    "SELECT data FROM kv_cache WHERE owner = ? AND cache_key = ?",
    [owner, key]
  );
  return row ? (JSON.parse(row.data) as T) : null;
}

let lastWrite: Promise<unknown> = Promise.resolve();

/** Transaksi dijalankan bergantian karena semua layar memakai koneksi SQLite yang sama. */
function inTransaction<T>(work: (db: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  const write = lastWrite.then(async () => {
    const db = await openDatabase();
    let result: T;
    await db.withTransactionAsync(async () => {
      result = await work(db);
    });
    return result!;
  });
  lastWrite = write.catch(() => {});
  return write;
}

/** Menyimpan perubahan beserta fotonya sekaligus: tersimpan keduanya atau tidak sama sekali. */
export function enqueueOperation(
  owner: string,
  entry: NewOutboxEntry,
  media?: Omit<MediaQueueRecord, "owner" | "state" | "createdAt">
): Promise<void> {
  return inTransaction(async (db) => {
    const now = new Date().toISOString();
    if (media) {
      await db.runAsync(
        "INSERT OR REPLACE INTO media_queue (id, owner, local_uri, base64, folder, remote_path, state, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)",
        [media.id, owner, media.localUri, media.base64 ?? null, media.folder, media.remotePath, now]
      );
    }
    await db.runAsync(
      "INSERT INTO outbox (owner, op_kind, entity_id, payload, context, state, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)",
      [
        owner,
        entry.opKind,
        entry.entityId,
        JSON.stringify(entry.payload),
        entry.context ? JSON.stringify(entry.context) : null,
        now,
      ]
    );
  });
}

export async function readOutbox(owner: string): Promise<OutboxRecord[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{
    seq: number;
    owner: string;
    op_kind: OutboxOpKind;
    entity_id: string;
    payload: string;
    context: string | null;
    state: QueueState;
    error_message: string | null;
    created_at: string;
  }>("SELECT * FROM outbox WHERE owner = ? ORDER BY seq ASC", [owner]);

  return rows.map((r) => ({
    seq: r.seq,
    owner: r.owner,
    opKind: r.op_kind,
    entityId: r.entity_id,
    payload: JSON.parse(r.payload),
    context: r.context ? (JSON.parse(r.context) as OperationContext) : undefined,
    state: r.state,
    errorMessage: r.error_message ?? undefined,
    createdAt: r.created_at,
  }));
}

export async function removeOutboxEntry({ seq }: Pick<OutboxRecord, "owner" | "seq">): Promise<void> {
  const db = await openDatabase();
  await db.runAsync("DELETE FROM outbox WHERE seq = ?", [seq]);
}

export async function markOutboxState(
  { seq }: Pick<OutboxRecord, "owner" | "seq">,
  state: QueueState,
  errorMessage?: string
): Promise<void> {
  const db = await openDatabase();
  await db.runAsync("UPDATE outbox SET state = ?, error_message = ? WHERE seq = ?", [
    state,
    errorMessage ?? null,
    seq,
  ]);
}

/** Entri gagal dicoba lagi di urutan paling belakang, dengan nomor antrean baru. */
export function resetFailedOutbox(owner: string): Promise<void> {
  return inTransaction(async (db) => {
    await db.runAsync(
      `INSERT INTO outbox (owner, op_kind, entity_id, payload, context, state, created_at)
       SELECT owner, op_kind, entity_id, payload, context, 'pending', created_at
       FROM outbox WHERE owner = ? AND state = 'failed' ORDER BY seq`,
      [owner]
    );
    await db.runAsync("DELETE FROM outbox WHERE owner = ? AND state = 'failed'", [owner]);
  });
}

export async function pruneSentOutbox(owner: string, createdBefore: string): Promise<void> {
  const db = await openDatabase();
  await db.runAsync("DELETE FROM outbox WHERE owner = ? AND state = 'sent' AND created_at < ?", [owner, createdBefore]);
}

export async function readPendingMedia(owner: string): Promise<MediaQueueRecord[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    owner: string;
    local_uri: string;
    base64: string | null;
    folder: MediaQueueRecord["folder"];
    remote_path: string;
    state: MediaQueueState;
    created_at: string;
  }>("SELECT * FROM media_queue WHERE owner = ? AND state = 'pending' ORDER BY created_at ASC", [owner]);

  return rows.map((r) => ({
    id: r.id,
    owner: r.owner,
    localUri: r.local_uri,
    base64: r.base64 ?? undefined,
    folder: r.folder,
    remotePath: r.remote_path,
    state: r.state,
    createdAt: r.created_at,
  }));
}

export async function markMediaState(id: string, state: MediaQueueState): Promise<void> {
  const db = await openDatabase();
  await db.runAsync("UPDATE media_queue SET state = ? WHERE id = ?", [state, id]);
}
