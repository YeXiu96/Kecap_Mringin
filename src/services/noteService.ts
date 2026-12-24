import * as Crypto from "expo-crypto";
import { supabase } from "@/lib/supabase";
import { RequestedDistributionItem } from "@/services/calculationService";
import { fetchSalesInventory } from "@/services/inventoryService";
import { uploadPhotoToStorage } from "@/services/mediaService";
import { queueOfflineOperation } from "@/services/syncService";
import { Note, NoteItem, NotePayment, NoteType, ReturnRecord } from "@/types/domain";

export interface NoteWithItems {
  note: Note;
  items: NoteItem[];
}

export interface NoteDetail extends NoteWithItems {
  payments: NotePayment[];
  returns: ReturnRecord[];
}

const noteListeners = new Set<(notes: readonly NoteWithItems[]) => void>();
let notesCache: readonly NoteWithItems[] = [];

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

export async function fetchNotes(): Promise<NoteWithItems[]> {
  const { data: notesRows, error: notesError } = await supabase
    .from("notes")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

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

  notesCache = (notesRows ?? []).map((row) => ({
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

  const snapshot = getCachedNotes();
  noteListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

export async function createDistributionNote(input: {
  storeId: string;
  noteType: NoteType;
  photoPath?: string;
  localPhotoUri?: string;
  items: readonly RequestedDistributionItem[];
  salesId?: string;
}): Promise<{ id: string; queued: boolean }> {
  const noteId = Crypto.randomUUID();
  const payloadItems = input.items.map((item) => ({
    product_id: item.productId,
    qty: item.qty,
  }));

  const targetPhotoPath = input.photoPath ?? (input.localPhotoUri ? `notes/${noteId}.jpg` : null);
  const rpcPayload = {
    p_note_id: noteId,
    p_store_id: input.storeId,
    p_note_type: input.noteType,
    p_photo_path: targetPhotoPath,
    p_items: payloadItems,
  };

  try {
    if (input.localPhotoUri && !input.photoPath) {
      await uploadPhotoToStorage(input.localPhotoUri, "notes", noteId);
    }
    const { error } = await supabase.rpc("create_distribution_note", rpcPayload);
    if (error) throw new Error(error.message);
    await Promise.all([fetchNotes(), fetchSalesInventory(input.salesId)]);
    return { id: noteId, queued: false };
  } catch (err: any) {
    if (input.salesId && /network|fetch|timeout|abort/i.test(err?.message || "")) {
      await queueOfflineOperation({
        userId: input.salesId,
        opKind: "CREATE_NOTE",
        entityId: noteId,
        payload: rpcPayload,
        localPhoto: input.localPhotoUri
          ? { id: noteId, localUri: input.localPhotoUri, folder: "notes", remotePath: `notes/${noteId}.jpg` }
          : undefined,
      });
      return { id: noteId, queued: true };
    }
    throw err;
  }
}

export async function fetchNoteDetail(noteId: string): Promise<NoteDetail> {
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

export async function recordConsignmentPayment(input: {
  noteId: string;
  noteItemId: string;
  qtyPaid: number;
  photoPath?: string;
}): Promise<string> {
  const paymentId = Crypto.randomUUID();
  const { error } = await supabase.rpc("record_consignment_payment", {
    p_payment_id: paymentId,
    p_note_id: input.noteId,
    p_note_item_id: input.noteItemId,
    p_qty_paid: input.qtyPaid,
    p_photo_path: input.photoPath ?? null,
  });
  if (error) throw new Error(error.message);
  await fetchNotes();
  return paymentId;
}

export async function withdrawConsignmentStock(input: {
  noteId: string;
  noteItemId: string;
  qty: number;
  salesId?: string;
}): Promise<void> {
  const { error } = await supabase.rpc("withdraw_consignment_stock", {
    p_note_id: input.noteId,
    p_note_item_id: input.noteItemId,
    p_qty: input.qty,
  });
  if (error) throw new Error(error.message);
  await Promise.all([fetchNotes(), fetchSalesInventory(input.salesId)]);
}

export async function recordReturn(input: {
  noteId: string;
  noteItemId: string;
  qty: number;
  reason: string;
  photoPath?: string;
  salesId?: string;
}): Promise<string> {
  const returnId = Crypto.randomUUID();
  const { error } = await supabase.rpc("record_return", {
    p_return_id: returnId,
    p_note_id: input.noteId,
    p_note_item_id: input.noteItemId,
    p_qty: input.qty,
    p_reason: input.reason,
    p_photo_path: input.photoPath ?? null,
  });
  if (error) throw new Error(error.message);
  await Promise.all([fetchNotes(), fetchSalesInventory(input.salesId)]);
  return returnId;
}
