import {
  enqueueOperation,
  markMediaState,
  markOutboxState,
  NewOutboxEntry,
  OutboxOpKind,
  OutboxRecord,
  pruneSentOutbox,
  readOutbox,
  readPendingMedia,
  removeOutboxEntry,
  resetFailedOutbox,
} from "@/lib/localStore";
import { getActiveUserId } from "@/lib/activeUser";
import { isDeviceOffline, withTimeout } from "@/lib/network";
import { supabase } from "@/lib/supabase";
import { uploadPhotoToStorage } from "@/services/mediaService";
import { operationNoteId, Snapshot } from "@/services/pendingOperations";

const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;
const UPLOAD_TIMEOUT_MS = 30_000;
/** Lama layar menunggu hasil kirim sebelum menganggapnya "menunggu kirim". Datanya sudah aman di HP. */
const SUBMIT_WAIT_MS = 8_000;
const KEEP_SENT_MS = 30 * 24 * 60 * 60 * 1_000;

export type SyncResult = "synced" | "offline" | "signed-out";

export interface SyncStatusSnapshot {
  pendingOutbox: number;
  failedOutbox: number;
  pendingMedia: number;
}

/** "local": berubah di HP saja. "server": server menerima atau menolak, jadi data terbaru perlu diambil. */
export type QueueEvent = "local" | "server";

const syncListeners = new Set<(status: SyncStatusSnapshot) => void>();
type QueueListener = (event: QueueEvent) => void | Promise<void>;
const queueListeners = new Set<QueueListener>();

export function subscribeSyncStatus(listener: (status: SyncStatusSnapshot) => void): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

/** Dipakai service data agar cache-nya mengikuti isi antrean. */
export function subscribeQueue(listener: QueueListener): () => void {
  queueListeners.add(listener);
  return () => {
    queueListeners.delete(listener);
  };
}

async function emitQueue(event: QueueEvent): Promise<void> {
  await Promise.all(
    [...queueListeners].map(async (fn) => {
      try {
        await fn(event);
      } catch (err) {
        console.warn("Tampilan antrean gagal diperbarui:", err);
      }
    })
  );
}

export async function getSyncStatus(userId: string): Promise<SyncStatusSnapshot> {
  const [outbox, media] = await Promise.all([readOutbox(userId), readPendingMedia(userId)]);
  return {
    pendingOutbox: outbox.filter((e) => e.state === "pending").length,
    failedOutbox: outbox.filter((e) => e.state === "failed").length,
    pendingMedia: media.length,
  };
}

async function notifySyncStatus(userId: string): Promise<void> {
  const status = await getSyncStatus(userId);
  syncListeners.forEach((fn) => fn(status));
}

/** Antrean milik akun yang sedang login. */
export async function readActiveQueue(): Promise<OutboxRecord[]> {
  const userId = getActiveUserId();
  return userId ? readOutbox(userId) : [];
}

/**
 * Data server hanya dipakai jika tidak ada entri yang menunggu, sebelum maupun sesudah request. Selama masih ada,
 * tidak pasti apakah server sudah menghitungnya, sehingga layar memakai salinan di HP ditambah isi antrean.
 */
export async function loadSnapshot<T>(load: () => Promise<T>): Promise<Snapshot<T>> {
  const settledSeq = async () => {
    const queue = await readActiveQueue();
    return queue.some((e) => e.state === "pending") ? null : Math.max(0, ...queue.map((e) => e.seq));
  };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const before = await settledSeq();
    if (before === null) break;
    const data = await load();
    if ((await settledSeq()) === before) return { data, seq: before };
  }
  throw new Error("Masih ada perubahan yang belum terkirim.");
}

export interface SubmitInput extends NewOutboxEntry {
  userId: string;
  localPhoto?: {
    id: string;
    localUri: string;
    base64: string;
    folder: "notes" | "payments" | "returns";
    remotePath: string;
  };
}

/**
 * Satu-satunya jalan mencatat transaksi: simpan dulu di HP, baru kirim ke server.
 * Karena sudah tersimpan sebelum request dimulai, transaksi tidak hilang walau aplikasi mati saat mengirim.
 */
export async function submitOperation(input: SubmitInput): Promise<{ queued: boolean }> {
  const { userId, localPhoto, ...entry } = input;
  await enqueueOperation(userId, entry, localPhoto);
  await emitQueue("local");
  await notifySyncStatus(userId);

  const finished = await withTimeout(syncAll(userId), SUBMIT_WAIT_MS).then(
    () => true,
    () => false
  );
  if (!finished) return { queued: true };

  const saved = (await readOutbox(userId)).find((e) => e.entityId === entry.entityId);
  if (saved?.state !== "failed") return { queued: saved?.state === "pending" };

  // Ditolak saat pengguna masih di layar: batalkan catatannya dan tampilkan alasannya.
  await removeOutboxEntry(saved);
  await emitQueue("local");
  await notifySyncStatus(userId);
  throw new Error(saved.errorMessage || "Ditolak oleh server.");
}

/** Menghapus catatan milik satu nota yang sudah ditolak server. */
export async function discardFailedOperations(userId: string, noteId: string): Promise<void> {
  const failed = (await readOutbox(userId)).filter((e) => e.state === "failed" && operationNoteId(e) === noteId);
  for (const entry of failed) await removeOutboxEntry(entry);
  await emitQueue("local");
  await notifySyncStatus(userId);
}

let activeSync: { userId: string; promise: Promise<SyncResult>; rerun: boolean } | null = null;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryDelay = RETRY_MIN_MS;

export async function syncAll(
  userId?: string | null,
  options: { retryFailed?: boolean } = {}
): Promise<SyncResult> {
  if (!userId) return "signed-out";

  if (options.retryFailed) {
    await resetFailedOutbox(userId);
    await emitQueue("local");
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
      result = await runSyncCycle(userId).catch((err): SyncResult => {
        console.warn("Sinkronisasi gagal:", err);
        return "offline";
      });
    } while (current.rerun && result !== "signed-out");
    if (activeSync === current) activeSync = null;
    await scheduleRetry(userId, result);
    await notifySyncStatus(userId);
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
  const outbox = await readOutbox(userId);
  const media = await readPendingMedia(userId);
  if (!outbox.some((e) => e.state === "pending") && media.length === 0) return;

  retryTimer = setTimeout(() => void syncAll(userId), retryDelay);
  retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS);
}

async function runSyncCycle(userId: string): Promise<SyncResult> {
  if (await isDeviceOffline()) return "offline";
  const { data, error } = await supabase.auth.getSession();
  if (error) return "offline";
  if (data.session?.user.id !== userId) return "signed-out";
  // Token dikunci di awal, supaya antrean akun ini tidak pernah terkirim atas nama akun lain.
  const authorization = `Bearer ${data.session.access_token}`;

  // 1) Upload antrean foto terlebih dahulu; foto yang rusak atau hilang tidak boleh menahan nota di belakangnya
  const pendingMedia = await readPendingMedia(userId);
  for (const media of pendingMedia) {
    try {
      if (!media.base64) {
        console.warn(`Foto ${media.id} tidak memiliki data base64.`);
        await markMediaState(media.id, "failed");
        continue;
      }
      await withTimeout(uploadPhotoToStorage(media.base64, media.folder, media.id), UPLOAD_TIMEOUT_MS);
      await markMediaState(media.id, "uploaded");
    } catch (err: any) {
      const msg = String(err?.message ?? err ?? "");
      if (isExpiredSession(err?.status, msg)) await supabase.auth.refreshSession();
      if (isTemporaryPhotoError(err?.status, msg)) {
        console.warn("Upload foto tertunda:", msg);
        return "offline";
      }
      const { data: latest } = await supabase.auth.getSession();
      if (latest.session?.user.id !== userId) return "signed-out";
      console.warn(`Foto ${media.id} gagal permanen (dilewati agar tidak memblokir outbox):`, msg);
      await markMediaState(media.id, "failed");
    }
  }

  // 2) Kirim antrean outbox secara berurutan (FIFO)
  const pendingOutbox = (await readOutbox(userId)).filter((e) => e.state === "pending");
  for (const entry of pendingOutbox) {
    const outcome = await dispatchOutboxEntry(entry, authorization);
    if (outcome.status === "retry") return "offline";
    if (outcome.status === "done") {
      await markOutboxState(entry, "sent");
      await emitQueue("server");
    } else {
      await markOutboxState(entry, "failed", outcome.message || "Ditolak oleh server");
      await emitQueue("server");
    }
    await notifySyncStatus(userId);
  }

  await pruneSentOutbox(userId, new Date(Date.now() - KEEP_SENT_MS).toISOString());
  return "synced";
}

/** Tanpa status berarti request tidak sampai. Error server dan sesi habis akan pulih sendiri. */
function isTemporaryStatus(status?: number): boolean {
  return !status || status === 401 || status === 408 || status === 429 || status >= 500;
}

function isExpiredSession(status: number | undefined, message: string): boolean {
  return status === 401 || /jwt expired|"exp" claim/i.test(message);
}

function isTemporaryPhotoError(status: number | undefined, message: string): boolean {
  if (isExpiredSession(status, message)) return true;
  return status ? isTemporaryStatus(status) : /network|fetch|timeout|abort|failed to connect/i.test(message);
}

const RPC_NAMES: Record<OutboxOpKind, string> = {
  SALES_PICKUP: "sales_pickup_stock",
  SALES_RETURN_WAREHOUSE: "sales_return_to_warehouse",
  CREATE_NOTE: "create_distribution_note",
  RECORD_PAYMENT: "record_consignment_payment",
  WITHDRAW_CONSIGNMENT: "withdraw_consignment_stock",
  RECORD_RETURN: "record_return",
  SUBMIT_SETTLEMENT: "submit_daily_settlement",
};

async function dispatchOutboxEntry(
  entry: OutboxRecord,
  authorization: string
): Promise<{ status: "done" | "retry" | "rejected"; message?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const { error, status } = await supabase
      .rpc(RPC_NAMES[entry.opKind], entry.payload)
      .setHeader("Authorization", authorization)
      .abortSignal(controller.signal);
    if (!error) return { status: "done" };
    if (isExpiredSession(status, error.message)) await supabase.auth.refreshSession();
    if (isTemporaryStatus(status)) return { status: "retry", message: error.message };
    console.warn(`Outbox ${entry.opKind} ditolak:`, error.message);
    return { status: "rejected", message: error.message || "Ditolak oleh server" };
  } finally {
    clearTimeout(timer);
  }
}
