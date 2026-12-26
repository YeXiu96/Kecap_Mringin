import * as Crypto from "expo-crypto";
import { assertSameAccount, getActiveUserId, onAccountSwitch } from "@/lib/activeUser";
import { readCache, writeCache } from "@/lib/localStore";
import { readRemote } from "@/lib/network";
import { supabase } from "@/lib/supabase";
import type { CompressedPhoto } from "@/services/mediaService";
import { RequestedDistributionItem } from "@/services/calculationService";
import { getCachedProducts } from "@/services/inventoryService";
import { applyToNoteDetail, applyToNotes, localItemId, notIncluded, Snapshot } from "@/services/pendingOperations";
import { loadSnapshot, readActiveQueue, submitOperation, subscribeQueue } from "@/services/syncService";
import { Note, NoteItem, NotePayment, NoteType, ReturnRecord } from "@/types/domain";
import type { OperationContext } from "@/types/sync";

export interface NoteWithItems {
  note: Note;
  items: NoteItem[];
}

export interface NoteDetail extends NoteWithItems {
  payments: NotePayment[];
  returns: ReturnRecord[];
}

const noteListeners = new Set<(notes: readonly NoteWithItems[]) => void>();
/** Data server terakhir. Yang ditampilkan ke layar (notesCache) adalah data ini ditambah isi antrean. */
let notesBase: Snapshot<readonly NoteWithItems[]> | null = null;
let notesCache: readonly NoteWithItems[] = [];
let ownerSummaryCache: OwnerDashboardSummary | null = null;
const CACHE_TTL_MS = 30_000;
let notesFetchedAt = 0;
let notesFetchedLimit = 0;
let summaryFetchedAt = 0;
const detailBase = new Map<string, Snapshot<NoteDetail>>();
const detailFetchedAt = new Map<string, number>();

onAccountSwitch(() => {
  notesBase = null;
  notesCache = [];
  ownerSummaryCache = null;
  notesFetchedAt = 0;
  notesFetchedLimit = 0;
  summaryFetchedAt = 0;
  detailBase.clear();
  detailFetchedAt.clear();
});

export function invalidateNoteCache(noteId?: string): void {
  notesFetchedAt = 0;
  if (noteId) detailFetchedAt.delete(noteId);
}

export function getCachedNoteDetail(noteId: string): NoteDetail | null {
  const existing = detailBase.get(noteId)?.data;
  if (existing) return existing;
  const fromList = notesCache.find((entry) => entry.note.id === noteId);
  if (fromList) {
    return { ...fromList, payments: [], returns: [] };
  }
  return null;
}
const NOTHING_LOADED = { data: [], seq: 0 };

const cacheOwner = () => getActiveUserId() ?? "shared";
const detailCacheKey = (noteId: string) => `note_detail:${noteId}`;

export function subscribeNotes(listener: (notes: readonly NoteWithItems[]) => void): () => void {
  noteListeners.add(listener);
  return () => {
    noteListeners.delete(listener);
  };
}

export function getCachedNotes(): NoteWithItems[] {
  return notesCache.map((entry) => ({
    note: { ...entry.note },
    items: entry.items.map((item) => ({ ...item })),
  }));
}

async function publishNotes(): Promise<NoteWithItems[]> {
  const current = notesBase;
  const queue = await readActiveQueue();
  if (notesBase !== current) return publishNotes();
  const base = current ?? NOTHING_LOADED;
  notesCache = applyToNotes(base.data, notIncluded(queue, base));
  const snapshot = getCachedNotes();
  noteListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

// Layar mengikuti antrean: langsung berubah saat dicatat, lalu diganti data server setelah terkirim.
subscribeQueue(async (event) => {
  if (notesBase) await publishNotes();
  if (event === "server") void fetchNotes({ force: true }).catch(() => {});
});

export interface OwnerDashboardSummary {
  totalWarehouse: number;
  activeProductsCount: number;
  activeBillingCount: number;
  totalPendingSettlements: number;
  activeSalesCount: number;
  totalSalesAccountsCount: number;
  totalSalesValue: number;
  unsettledCash?: number;
  unsettledSalesCount?: number;
  dailySales7d?: {
    date: string;
    bottles: number;
  }[];
  salesPerformance: {
    id: string;
    fullName: string;
    isActive: boolean;
    bottles: number;
    revenue: number;
  }[];
}

export function getCachedOwnerDashboardSummary(): OwnerDashboardSummary | null {
  return ownerSummaryCache;
}

export async function fetchOwnerDashboardSummary(options?: {
  force?: boolean;
}): Promise<OwnerDashboardSummary | null> {
  const userId = getActiveUserId();
  if (!ownerSummaryCache) {
    const warm = await readCache<OwnerDashboardSummary>("owner", "dashboard_summary").catch(() => null);
    if (warm) ownerSummaryCache = warm;
  }
  if (ownerSummaryCache && !options?.force && Date.now() - summaryFetchedAt < CACHE_TTL_MS) {
    return ownerSummaryCache;
  }
  try {
    const summary = await readRemote(async () => {
      const { data, error } = await supabase.rpc("get_owner_dashboard_summary");
      if (error || !data) throw new Error(error?.message || "Ringkasan owner tidak tersedia");
      return data as OwnerDashboardSummary;
    });
    assertSameAccount(userId);
    ownerSummaryCache = summary;
    summaryFetchedAt = Date.now();
    void writeCache("owner", "dashboard_summary", summary).catch(() => {});
    return summary;
  } catch {
    return ownerSummaryCache ?? readCache<OwnerDashboardSummary>("owner", "dashboard_summary").catch(() => null);
  }
}

interface FetchNotesOptions {
  activeConsignmentOnly?: boolean;
  beforeCreatedAt?: string;
  limit?: number;
  force?: boolean;
}

async function queryNotes(options?: FetchNotesOptions): Promise<NoteWithItems[]> {
  const limit = options?.limit ?? 100;
  let query = supabase
    .from("notes")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (options?.activeConsignmentOnly) {
    query = query.eq("note_type", "CONSIGNMENT").eq("lifecycle_status", "ACTIVE");
  }
  if (options?.beforeCreatedAt) {
    query = query.lt("created_at", options.beforeCreatedAt);
  }

  const { data: notesRows, error: notesError } = await query;
  if (notesError) throw new Error(notesError.message);

  const noteIds = (notesRows ?? []).map((n) => n.id);
  let itemsRows: any[] = [];
  if (noteIds.length > 0) {
    const { data, error: itemsError } = await supabase
      .from("note_items")
      .select("*")
      .in("note_id", noteIds);
    if (itemsError) throw new Error(itemsError.message);
    itemsRows = data ?? [];
  }

  const itemsByNote = new Map<string, NoteItem[]>();
  for (const row of itemsRows) {
    const list = itemsByNote.get(row.note_id) ?? [];
    list.push({
      id: row.id,
      noteId: row.note_id,
      productId: row.product_id,
      productNameSnapshot: row.product_name_snapshot,
      qtyInitial: row.qty_initial,
      qtyPaid: row.qty_paid,
      qtyWithdrawn: row.qty_withdrawn,
      qtyDamaged: row.qty_damaged,
      factoryPriceSnapshot: row.factory_price_snapshot,
      salesMarginSnapshot: row.sales_margin_snapshot,
      storePriceSnapshot: row.store_price_snapshot,
    });
    itemsByNote.set(row.note_id, list);
  }

  return (notesRows ?? []).map((row) => ({
    note: {
      id: row.id,
      storeId: row.store_id,
      creatorSalesId: row.creator_sales_id,
      assignedSalesId: row.assigned_sales_id,
      noteType: row.note_type,
      colorStatus: row.color_status,
      lifecycleStatus: row.lifecycle_status,
      photoPath: row.photo_path ?? undefined,
      cancelReason: row.cancel_reason ?? undefined,
      cancelledBy: row.cancelled_by ?? undefined,
      cancelledAt: row.cancelled_at ?? undefined,
      createdAt: row.created_at,
    },
    items: itemsByNote.get(row.id) ?? [],
  }));
}

export async function fetchNotes(options?: FetchNotesOptions): Promise<NoteWithItems[]> {
  if (options?.beforeCreatedAt) {
    const older = await loadSnapshot(() => readRemote(() => queryNotes(options)));
    return applyToNotes(older.data, notIncluded(await readActiveQueue(), older), { includeNew: false });
  }

  const userId = getActiveUserId();
  const owner = cacheOwner();
  const activeOnly = options?.activeConsignmentOnly ?? false;
  const cacheKey = activeOnly ? "notes_active_consignment" : "notes_recent";
  if (!activeOnly && !notesBase) {
    const warm = await readCache<Snapshot<NoteWithItems[]>>(owner, cacheKey).catch(() => null);
    if (warm) {
      notesBase = warm;
      await publishNotes();
    }
  }
  const limit = options?.limit ?? 100;
  const isFresh = Date.now() - notesFetchedAt < CACHE_TTL_MS && limit <= notesFetchedLimit;
  if (!activeOnly && notesBase && !options?.force && isFresh) {
    return publishNotes();
  }
  let base: Snapshot<readonly NoteWithItems[]>;
  try {
    base = await loadSnapshot(() => readRemote(() => queryNotes(options)));
    assertSameAccount(userId);
    if (!activeOnly) {
      notesFetchedAt = Date.now();
      notesFetchedLimit = limit;
    }
    void writeCache(owner, cacheKey, base).catch(() => {});
  } catch (err) {
    const cached = await readCache<Snapshot<NoteWithItems[]>>(owner, cacheKey).catch(() => null);
    if (!cached && (await readActiveQueue()).length === 0) throw err;
    assertSameAccount(userId);
    base = cached ?? NOTHING_LOADED;
  }

  if (activeOnly) {
    return applyToNotes(base.data, notIncluded(await readActiveQueue(), base)).filter(
      ({ note }) => note.noteType === "CONSIGNMENT" && note.lifecycleStatus === "ACTIVE"
    );
  }
  notesBase = base;
  return publishNotes();
}

/** Menyalin harga produk saat ini supaya nota yang belum terkirim menampilkan nilai yang benar. */
function snapshotItems(
  noteId: string,
  noteType: NoteType,
  requested: readonly RequestedDistributionItem[]
): NoteItem[] {
  const products = new Map(getCachedProducts().map((p) => [p.id, p]));
  return requested.map(({ productId, qty }, index) => {
    const product = products.get(productId);
    return {
      id: localItemId(noteId, index),
      noteId,
      productId,
      productNameSnapshot: product?.name ?? "Produk",
      qtyInitial: qty,
      qtyPaid: noteType === "UPFRONT" ? qty : 0,
      qtyWithdrawn: 0,
      qtyDamaged: 0,
      factoryPriceSnapshot: product?.factoryPrice ?? 0,
      salesMarginSnapshot: product?.salesMargin ?? 0,
      storePriceSnapshot: product?.storePrice ?? 0,
    };
  });
}

export async function createDistributionNote(input: {
  storeId: string;
  noteType: NoteType;
  localPhoto?: CompressedPhoto;
  items: readonly RequestedDistributionItem[];
  salesId: string;
}): Promise<{ id: string; queued: boolean }> {
  const noteId = Crypto.randomUUID();
  const photoPath = `notes/${noteId}.jpg`;
  const { queued } = await submitOperation({
    userId: input.salesId,
    opKind: "CREATE_NOTE",
    entityId: noteId,
    payload: {
      p_note_id: noteId,
      p_store_id: input.storeId,
      p_note_type: input.noteType,
      p_photo_path: input.localPhoto ? photoPath : null,
      p_items: input.items.map((item) => ({ product_id: item.productId, qty: item.qty })),
    },
    context: { noteType: input.noteType, items: snapshotItems(noteId, input.noteType, input.items) },
    localPhoto: input.localPhoto
      ? {
          id: noteId,
          localUri: input.localPhoto.uri,
          base64: input.localPhoto.base64,
          folder: "notes",
          remotePath: photoPath,
        }
      : undefined,
  });
  return { id: noteId, queued };
}

/** Detail nota: data server jika ada sinyal, selain itu salinan di HP, ditambah isi antrean. */
export async function fetchNoteDetail(
  noteId: string,
  options?: { force?: boolean }
): Promise<NoteDetail> {
  const userId = getActiveUserId();
  const existing = detailBase.get(noteId);
  const lastAt = detailFetchedAt.get(noteId) ?? 0;
  if (existing && !options?.force && Date.now() - lastAt < CACHE_TTL_MS) {
    return applyToNoteDetail(existing.data, notIncluded(await readActiveQueue(), existing));
  }

  let base: Snapshot<NoteDetail> | null = null;
  try {
    base = await loadSnapshot(() => readRemote(() => queryNoteDetail(noteId)));
    assertSameAccount(userId);
    detailFetchedAt.set(noteId, Date.now());
    void writeCache(cacheOwner(), detailCacheKey(noteId), base).catch(() => {});
  } catch (err) {
    assertSameAccount(userId);
    base = await savedDetail(noteId);
    if (!base) throw err;
  }
  detailBase.set(noteId, base);
  return applyToNoteDetail(base.data, notIncluded(await readActiveQueue(), base));
}

async function savedDetail(noteId: string): Promise<Snapshot<NoteDetail> | null> {
  const listed = notesBase?.data.find((entry) => entry.note.id === noteId);
  const fromList = listed && notesBase ? { data: { ...listed, payments: [], returns: [] }, seq: notesBase.seq } : null;
  const saved =
    detailBase.get(noteId) ??
    (await readCache<Snapshot<NoteDetail>>(cacheOwner(), detailCacheKey(noteId)).catch(() => null));
  if (saved || fromList) return saved ?? fromList;

  // Nota yang dibuat di HP ini dan belum pernah diambil dari server.
  const [created] = applyToNotes([], await readActiveQueue()).filter((entry) => entry.note.id === noteId);
  return created ? { data: { ...created, payments: [], returns: [] }, seq: 0 } : null;
}

async function queryNoteDetail(noteId: string): Promise<NoteDetail> {
  const [noteRes, itemsRes, paymentsRes, returnsRes] = await Promise.all([
    supabase.from("notes").select("*").eq("id", noteId).single(),
    supabase.from("note_items").select("*").eq("note_id", noteId),
    supabase
      .from("note_payments")
      .select("*")
      .eq("note_id", noteId)
      .order("paid_at", { ascending: false }),
    supabase
      .from("returns")
      .select("*")
      .eq("note_id", noteId)
      .order("created_at", { ascending: false }),
  ]);

  if (noteRes.error) throw new Error(noteRes.error.message);
  if (itemsRes.error) throw new Error(itemsRes.error.message);
  if (paymentsRes.error) throw new Error(paymentsRes.error.message);
  if (returnsRes.error) throw new Error(returnsRes.error.message);

  const row = noteRes.data;
  return {
    note: {
      id: row.id,
      storeId: row.store_id,
      creatorSalesId: row.creator_sales_id,
      assignedSalesId: row.assigned_sales_id,
      noteType: row.note_type,
      colorStatus: row.color_status,
      lifecycleStatus: row.lifecycle_status,
      photoPath: row.photo_path ?? undefined,
      cancelReason: row.cancel_reason ?? undefined,
      cancelledBy: row.cancelled_by ?? undefined,
      cancelledAt: row.cancelled_at ?? undefined,
      createdAt: row.created_at,
    },
    items: (itemsRes.data ?? []).map((item) => ({
      id: item.id,
      noteId: item.note_id,
      productId: item.product_id,
      productNameSnapshot: item.product_name_snapshot,
      qtyInitial: item.qty_initial,
      qtyPaid: item.qty_paid,
      qtyWithdrawn: item.qty_withdrawn,
      qtyDamaged: item.qty_damaged,
      factoryPriceSnapshot: item.factory_price_snapshot,
      salesMarginSnapshot: item.sales_margin_snapshot,
      storePriceSnapshot: item.store_price_snapshot,
    })),
    payments: (paymentsRes.data ?? []).map((p) => ({
      id: p.id,
      noteId: p.note_id,
      noteItemId: p.note_item_id,
      qtyPaid: p.qty_paid,
      amountReceived: p.amount_received,
      factoryAmount: p.factory_amount,
      salesAmount: p.sales_amount,
      receivedBy: p.received_by,
      settlementId: p.settlement_id,
      photoPath: p.photo_path ?? undefined,
      paidAt: p.paid_at,
      createdAt: p.created_at,
    })),
    returns: (returnsRes.data ?? []).map((r) => ({
      id: r.id,
      noteId: r.note_id,
      noteItemId: r.note_item_id,
      storeId: r.store_id,
      salesId: r.sales_id,
      qty: r.qty,
      reason: r.reason,
      resolution: r.resolution,
      photoPath: r.photo_path ?? undefined,
      createdAt: r.created_at,
    })),
  };
}

function itemContext(noteId: string, noteItemId: string): OperationContext {
  const source = detailBase.get(noteId)?.data ?? notesBase?.data.find((entry) => entry.note.id === noteId);
  return {
    noteType: source?.note.noteType,
    item: source?.items.find((item) => item.id === noteItemId),
  };
}

export async function recordConsignmentPayment(input: {
  noteId: string;
  noteItemId: string;
  qtyPaid: number;
  localPhoto?: CompressedPhoto;
  salesId: string;
}): Promise<{ id: string; queued: boolean }> {
  const paymentId = Crypto.randomUUID();
  const photoPath = `payments/${paymentId}.jpg`;
  const { queued } = await submitOperation({
    userId: input.salesId,
    opKind: "RECORD_PAYMENT",
    entityId: paymentId,
    payload: {
      p_payment_id: paymentId,
      p_note_id: input.noteId,
      p_note_item_id: input.noteItemId,
      p_qty_paid: input.qtyPaid,
      p_photo_path: input.localPhoto ? photoPath : null,
    },
    context: itemContext(input.noteId, input.noteItemId),
    localPhoto: input.localPhoto
      ? {
          id: paymentId,
          localUri: input.localPhoto.uri,
          base64: input.localPhoto.base64,
          folder: "payments",
          remotePath: photoPath,
        }
      : undefined,
  });
  return { id: paymentId, queued };
}

export async function withdrawConsignmentStock(input: {
  noteId: string;
  noteItemId: string;
  qty: number;
  salesId: string;
}): Promise<{ queued: boolean }> {
  const withdrawId = Crypto.randomUUID();
  return submitOperation({
    userId: input.salesId,
    opKind: "WITHDRAW_CONSIGNMENT",
    entityId: withdrawId,
    payload: {
      p_note_id: input.noteId,
      p_note_item_id: input.noteItemId,
      p_qty: input.qty,
      p_withdraw_id: withdrawId,
    },
    context: itemContext(input.noteId, input.noteItemId),
  });
}

export async function recordReturn(input: {
  noteId: string;
  noteItemId: string;
  qty: number;
  reason: string;
  localPhoto?: CompressedPhoto;
  salesId: string;
}): Promise<{ id: string; queued: boolean }> {
  const returnId = Crypto.randomUUID();
  const photoPath = `returns/${returnId}.jpg`;
  const { queued } = await submitOperation({
    userId: input.salesId,
    opKind: "RECORD_RETURN",
    entityId: returnId,
    payload: {
      p_return_id: returnId,
      p_note_id: input.noteId,
      p_note_item_id: input.noteItemId,
      p_qty: input.qty,
      p_reason: input.reason,
      p_photo_path: input.localPhoto ? photoPath : null,
    },
    context: itemContext(input.noteId, input.noteItemId),
    localPhoto: input.localPhoto
      ? {
          id: returnId,
          localUri: input.localPhoto.uri,
          base64: input.localPhoto.base64,
          folder: "returns",
          remotePath: photoPath,
        }
      : undefined,
  });
  invalidateNoteCache(input.noteId);
  return { id: returnId, queued };
}
