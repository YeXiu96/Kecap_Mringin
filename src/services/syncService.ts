import {
  enqueueMedia,
  enqueueOutbox,
  markMediaState,
  markOutboxState,
  OutboxOpKind,
  OutboxRecord,
  readOutbox,
  readPendingMedia,
  removeOutboxEntry,
  resetFailedOutbox,
} from "@/lib/localStore";
import { supabase } from "@/lib/supabase";
import { uploadPhotoToStorage } from "@/services/mediaService";

const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 60_000;

export type SyncResult = "synced" | "offline" | "signed-out";

export interface SyncStatusSnapshot {
  pendingOutbox: number;
  failedOutbox: number;
  pendingMedia: number;
}

const syncListeners = new Set<(status: SyncStatusSnapshot) => void>();

export function subscribeSyncStatus(listener: (status: SyncStatusSnapshot) => void): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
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

export async function queueOfflineOperation(input: {
  userId: string;
  opKind: OutboxOpKind;
  entityId: string;
  payload: Record<string, unknown>;
  localPhoto?: { id: string; localUri: string; folder: "notes" | "payments" | "returns"; remotePath: string };
}): Promise<void> {
  if (input.localPhoto) {
    await enqueueMedia({
      id: input.localPhoto.id,
      owner: input.userId,
      localUri: input.localPhoto.localUri,
      folder: input.localPhoto.folder,
      remotePath: input.localPhoto.remotePath,
    });
  }
  await enqueueOutbox(input.userId, {
    opKind: input.opKind,
    entityId: input.entityId,
    payload: input.payload,
  });
  await notifySyncStatus(input.userId);
  void syncAll(input.userId);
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
  const { data, error } = await supabase.auth.getSession();
  if (error) return "offline";
  if (data.session?.user.id !== userId) return "signed-out";

  // 1) Upload antrean foto terlebih dahulu; pisahkan error jaringan vs file hilang agar tidak head-of-line blocking
  const pendingMedia = await readPendingMedia(userId);
  for (const media of pendingMedia) {
    try {
      await uploadPhotoToStorage(media.localUri, media.folder, media.id);
      await markMediaState(media.id, "uploaded");
    } catch (err: any) {
      const msg = String(err?.message ?? err ?? "");
      if (isTemporaryNetworkError(msg)) {
        console.warn("Upload foto tertunda:", err);
        return "offline";
      }
      console.warn(`Foto ${media.id} gagal permanen (dilewati agar tidak memblokir outbox):`, msg);
      await markMediaState(media.id, "failed");
    }
  }

  // 2) Kirim antrean outbox secara berurutan (FIFO)
  const pendingOutbox = (await readOutbox(userId)).filter((e) => e.state === "pending");
  for (const entry of pendingOutbox) {
    const outcome = await dispatchOutboxEntry(entry);
    if (outcome.status === "retry") return "offline";
    if (outcome.status === "done") {
      await removeOutboxEntry(entry.seq);
    } else {
      await markOutboxState(entry.seq, "failed", outcome.message || "Ditolak oleh server");
    }
    await notifySyncStatus(userId);
  }

  return "synced";
}

function isTemporaryNetworkError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("network") ||
    lower.includes("fetch") ||
    lower.includes("timeout") ||
    lower.includes("abort") ||
    lower.includes("failed to connect")
  );
}

async function dispatchOutboxEntry(
  entry: OutboxRecord
): Promise<{ status: "done" | "retry" | "rejected"; message?: string }> {
  let rpcName = "";
  switch (entry.opKind) {
    case "SALES_PICKUP":
      rpcName = "sales_pickup_stock";
      break;
    case "SALES_RETURN_WAREHOUSE":
      rpcName = "sales_return_to_warehouse";
      break;
    case "CREATE_NOTE":
      rpcName = "create_distribution_note";
      break;
    case "RECORD_PAYMENT":
      rpcName = "record_consignment_payment";
      break;
    case "WITHDRAW_CONSIGNMENT":
      rpcName = "withdraw_consignment_stock";
      break;
    case "RECORD_RETURN":
      rpcName = "record_return";
      break;
    case "SUBMIT_SETTLEMENT":
      rpcName = "submit_daily_settlement";
      break;
  }

  const { error } = await supabase.rpc(rpcName, entry.payload);
  if (!error) return { status: "done" };
  const errMsg = error.message || "Ditolak oleh server";
  if (isTemporaryNetworkError(errMsg)) return { status: "retry", message: errMsg };
  console.warn(`Outbox ${entry.opKind} ditolak:`, errMsg);
  return { status: "rejected", message: errMsg };
}
