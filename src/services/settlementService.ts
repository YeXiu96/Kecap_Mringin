import { assertSameAccount, getActiveUserId, onAccountSwitch } from "@/lib/activeUser";
import { readCache, writeCache } from "@/lib/localStore";
import { readRemote } from "@/lib/network";
import { supabase } from "@/lib/supabase";
import { calculateExpectedSettlement } from "@/services/calculationService";
import { fetchSalesInventory, getCachedSalesInventory, refreshStock } from "@/services/inventoryService";
import { fetchNotes, invalidateNoteCache } from "@/services/noteService";
import { applyToSettlements, applyToUnsettledPayments, notIncluded, Snapshot } from "@/services/pendingOperations";
import { loadSnapshot, readActiveQueue, submitOperation, subscribeQueue } from "@/services/syncService";
import { NotePayment, Settlement } from "@/types/domain";
import * as Crypto from "expo-crypto";

const settlementListeners = new Set<(items: readonly Settlement[]) => void>();
/** Data server terakhir. Yang ditampilkan ke layar adalah data ini ditambah isi antrean. */
let settlementsBase: Snapshot<readonly Settlement[]> | null = null;
/** Sales yang setorannya sedang ditampilkan; "all" untuk owner. */
let settlementsScope = "all";
let unsettledBase: Snapshot<readonly NotePayment[]> | null = null;
let settlementsCache: readonly Settlement[] = [];
const CACHE_TTL_MS = 30_000;
const fetchedAt: Record<string, number> = {};

onAccountSwitch(() => {
  settlementsBase = null;
  settlementsScope = "all";
  unsettledBase = null;
  settlementsCache = [];
  for (const key of Object.keys(fetchedAt)) delete fetchedAt[key];
});

export function getCachedSettlements(): Settlement[] {
  return settlementsCache.map((s) => ({ ...s }));
}

export function subscribeSettlements(listener: (items: readonly Settlement[]) => void): () => void {
  settlementListeners.add(listener);
  return () => {
    settlementListeners.delete(listener);
  };
}

async function publishSettlements(): Promise<Settlement[]> {
  const current = settlementsBase;
  const queue = await readActiveQueue();
  if (settlementsBase !== current) return publishSettlements();
  const base = current ?? { data: [], seq: 0 };
  const snapshot = applyToSettlements(base.data, notIncluded(queue, base));
  settlementsCache = snapshot;
  settlementListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

async function currentUnsettledPayments(): Promise<NotePayment[]> {
  const base = unsettledBase ?? { data: [], seq: 0 };
  return applyToUnsettledPayments(base.data, notIncluded(await readActiveQueue(), base));
}

subscribeQueue(async (event) => {
  if (!settlementsBase) return;
  await publishSettlements();
  if (event === "server") {
    void fetchSettlements(settlementsScope === "all" ? undefined : settlementsScope, { force: true }).catch(() => { });
  }
});

export async function fetchSettlements(
  salesId?: string,
  options?: { force?: boolean }
): Promise<Settlement[]> {
  const userId = getActiveUserId();
  const cacheOwner = salesId ?? "all";
  const cacheKey = `settlements:${cacheOwner}`;
  if (!settlementsBase || settlementsScope !== cacheOwner) {
    const warm = await readCache<Snapshot<Settlement[]>>(cacheOwner, "settlements").catch(() => null);
    if (warm) {
      settlementsScope = cacheOwner;
      settlementsBase = warm;
      await publishSettlements();
    }
  }
  if (
    settlementsBase &&
    settlementsScope === cacheOwner &&
    !options?.force &&
    fetchedAt[cacheKey] !== undefined &&
    Date.now() - fetchedAt[cacheKey] < CACHE_TTL_MS
  ) {
    return publishSettlements();
  }
  let base: Snapshot<readonly Settlement[]>;
  try {
    base = await loadSnapshot(() =>
      readRemote(async () => {
        let query = supabase
          .from("settlements")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100);

        if (salesId) query = query.eq("sales_id", salesId);
        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return (data ?? []).map((row) => ({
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
      })
    );
    assertSameAccount(userId);
    fetchedAt[cacheKey] = Date.now();
    void writeCache(cacheOwner, "settlements", base).catch(() => { });
  } catch (err) {
    assertSameAccount(userId);
    const cached = await readCache<Snapshot<Settlement[]>>(cacheOwner, "settlements").catch(() => null);
    if (!cached) throw err;
    base = cached;
  }
  settlementsScope = cacheOwner;
  settlementsBase = base;
  return publishSettlements();
}

export async function fetchUnsettledPayments(salesId?: string): Promise<NotePayment[]> {
  const userId = getActiveUserId();
  const cacheOwner = salesId ?? "all";
  try {
    const loaded = await loadSnapshot(() =>
      readRemote(async () => {
        let query = supabase
          .from("note_payments")
          .select("*")
          .is("settlement_id", null)
          .order("paid_at", { ascending: false });

        if (salesId) query = query.eq("received_by", salesId);
        const { data, error } = await query;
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
      })
    );
    assertSameAccount(userId);
    unsettledBase = loaded;
    void writeCache(cacheOwner, "unsettled_payments", loaded).catch(() => { });
  } catch (err) {
    assertSameAccount(userId);
    const cached = await readCache<Snapshot<NotePayment[]>>(cacheOwner, "unsettled_payments").catch(() => null);
    if (!cached) throw err;
    unsettledBase = cached;
  }
  return currentUnsettledPayments();
}

export async function submitDailySettlement(input: {
  submittedCash: number;
  submittedGoodStock: number;
  submittedDamagedStock: number;
  discrepancyNote?: string;
  salesId: string;
}): Promise<{ id: string; queued: boolean }> {
  const settlementId = Crypto.randomUUID();
  const expected = calculateExpectedSettlement(await currentUnsettledPayments(), getCachedSalesInventory());
  const { queued } = await submitOperation({
    userId: input.salesId,
    opKind: "SUBMIT_SETTLEMENT",
    entityId: settlementId,
    payload: {
      p_settlement_id: settlementId,
      p_submitted_cash: input.submittedCash,
      p_submitted_good_stock: input.submittedGoodStock,
      p_submitted_damaged_stock: input.submittedDamagedStock,
      p_discrepancy_note: input.discrepancyNote ?? null,
    },
    context: { expectedCash: expected.expectedCash, expectedGoodStock: expected.expectedGoodStock },
  });
  return { id: settlementId, queued };
}

export async function confirmSettlement(input: {
  settlementId: string;
  isMatch: boolean;
  discrepancyNote?: string;
  submittedCash?: number;
  submittedGoodStock?: number;
  submittedDamagedStock?: number;
}): Promise<void> {
  const { error } = await supabase.rpc("confirm_settlement", {
    p_settlement_id: input.settlementId,
    p_is_match: input.isMatch,
    p_discrepancy_note: input.discrepancyNote ?? null,
    p_submitted_cash: input.submittedCash ?? null,
    p_submitted_good_stock: input.submittedGoodStock ?? null,
    p_submitted_damaged_stock: input.submittedDamagedStock ?? null,
  });
  if (error) throw new Error(error.message);
  await Promise.all([
    fetchSettlements(undefined, { force: true }),
    fetchSalesInventory(undefined, { force: true }),
  ]);
}

export async function handoverNoteAssignment(noteId: string, newSalesId: string): Promise<void> {
  const { error } = await supabase.rpc("handover_note_assignment", {
    p_note_id: noteId,
    p_new_sales_id: newSalesId,
  });
  if (error) throw new Error(error.message);
  invalidateNoteCache(noteId);
  await fetchNotes({ force: true });
}

export async function cancelNote(noteId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc("cancel_note", {
    p_note_id: noteId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  invalidateNoteCache(noteId);
  await Promise.all([fetchNotes({ force: true }), refreshStock()]);
}
