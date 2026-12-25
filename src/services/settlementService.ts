import * as Crypto from "expo-crypto";
import { readCache, writeCache } from "@/lib/localStore";
import { supabase } from "@/lib/supabase";
import { fetchSalesInventory } from "@/services/inventoryService";
import { fetchNotes } from "@/services/noteService";
import { queueOfflineOperation } from "@/services/syncService";
import { NotePayment, Settlement } from "@/types/domain";

const settlementListeners = new Set<(items: readonly Settlement[]) => void>();
let settlementsCache: readonly Settlement[] = [];

export function subscribeSettlements(listener: (items: readonly Settlement[]) => void): () => void {
  settlementListeners.add(listener);
  return () => {
    settlementListeners.delete(listener);
  };
}

export async function fetchSettlements(salesId?: string): Promise<Settlement[]> {
  const cacheOwner = salesId ?? "all";
  try {
    let query = supabase
      .from("settlements")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (salesId) query = query.eq("sales_id", salesId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);

    settlementsCache = (data ?? []).map((row) => ({
      id: row.id,
      salesId: row.sales_id,
      settlementDate: row.settlement_date,
      expectedCash: row.expected_cash,
      submittedCash: row.submitted_cash,
      expectedGoodStock: row.expected_good_stock,
      submittedGoodStock: row.submitted_good_stock,
      submittedDamagedStock: row.submitted_damaged_stock,
      discrepancyNote: row.discrepancy_note ?? undefined,
      status: row.status,
      confirmedBy: row.confirmed_by ?? undefined,
      createdAt: row.created_at,
    }));
    void writeCache(cacheOwner, "settlements", settlementsCache).catch(() => {});
  } catch (err) {
    const cached = await readCache<Settlement[]>(cacheOwner, "settlements").catch(() => null);
    if (!cached) throw err;
    settlementsCache = cached;
  }

  const snapshot = settlementsCache.map((s) => ({ ...s }));
  settlementListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

export async function fetchUnsettledPayments(salesId: string): Promise<NotePayment[]> {
  const { data, error } = await supabase
    .from("note_payments")
    .select("*")
    .eq("received_by", salesId)
    .is("settlement_id", null)
    .order("paid_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({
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
  }));
}

export async function submitDailySettlement(input: {
  submittedCash: number;
  submittedGoodStock: number;
  submittedDamagedStock: number;
  discrepancyNote?: string;
  salesId?: string;
}): Promise<string> {
  const settlementId = Crypto.randomUUID();
  const payload = {
    p_settlement_id: settlementId,
    p_submitted_cash: input.submittedCash,
    p_submitted_good_stock: input.submittedGoodStock,
    p_submitted_damaged_stock: input.submittedDamagedStock,
    p_discrepancy_note: input.discrepancyNote ?? null,
  };
  try {
    const { error } = await supabase.rpc("submit_daily_settlement", payload);
    if (error) throw new Error(error.message);
    await fetchSettlements(input.salesId);
    return settlementId;
  } catch (err: any) {
    if (input.salesId && /network|fetch|timeout|abort/i.test(err?.message || "")) {
      await queueOfflineOperation({
        userId: input.salesId,
        opKind: "SUBMIT_SETTLEMENT",
        entityId: settlementId,
        payload,
      });
      return settlementId;
    }
    throw err;
  }
}

export async function confirmSettlement(input: {
  settlementId: string;
  isMatch: boolean;
  discrepancyNote?: string;
}): Promise<void> {
  const { error } = await supabase.rpc("confirm_settlement", {
    p_settlement_id: input.settlementId,
    p_is_match: input.isMatch,
    p_discrepancy_note: input.discrepancyNote ?? null,
  });
  if (error) throw new Error(error.message);
  await Promise.all([fetchSettlements(), fetchSalesInventory()]);
}

export async function handoverNoteAssignment(noteId: string, newSalesId: string): Promise<void> {
  const { error } = await supabase.rpc("handover_note_assignment", {
    p_note_id: noteId,
    p_new_sales_id: newSalesId,
  });
  if (error) throw new Error(error.message);
  await fetchNotes();
}

export async function cancelNote(noteId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc("cancel_note", {
    p_note_id: noteId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  await fetchNotes();
}
