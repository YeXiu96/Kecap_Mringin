import type { OutboxRecord } from "@/lib/localStore";
import {
  calculateRemainingConsignment,
  deriveNoteColorStatus,
  deriveNoteLifecycleStatus,
} from "@/services/domainRules";
import type { NoteDetail, NoteWithItems } from "@/services/noteService";
import type { Note, NoteItem, NotePayment, Product, ReturnRecord, SalesInventory, Settlement } from "@/types/domain";

/**
 * Menerapkan isi antrean ke data server, supaya layar langsung menampilkan keadaan sebenarnya di lapangan.
 * Semua fungsi di sini murni: tidak membaca database atau jaringan.
 *
 * "pending" ikut dihitung dan ditandai, "failed" hanya ditandai karena ditolak server,
 * "sent" ikut dihitung tanpa tanda (sudah diterima server, tetapi data terbaru belum sempat diambil).
 */
type Operation = OutboxRecord;

/** Salinan data server yang sudah memuat semua entri antrean sampai nomor `seq`. */
export interface Snapshot<T> {
  data: T;
  seq: number;
}

/** Entri yang belum termuat di salinan data. Entri gagal selalu ikut supaya tandanya tampil. */
export function notIncluded(queue: readonly OutboxRecord[], snapshot: Pick<Snapshot<unknown>, "seq">): OutboxRecord[] {
  return queue.filter((op) => op.seq > snapshot.seq || op.state === "failed");
}

const LOCAL_ITEM_PREFIX = "local:";

export const localItemId = (noteId: string, index: number) => `${LOCAL_ITEM_PREFIX}${noteId}:${index}`;

/** Item buatan HP belum punya id dari server, jadi belum bisa dibayar, ditarik, atau diretur. */
export const isLocalItem = (item: Pick<NoteItem, "id">) => item.id.startsWith(LOCAL_ITEM_PREFIX);

const text = (value: unknown) => (typeof value === "string" ? value : "");
const count = (value: unknown) => Number(value) || 0;
const counts = (op: Operation) => op.state !== "failed";

export function operationNoteId(op: Pick<Operation, "opKind" | "payload">): string | null {
  return text(op.payload.p_note_id) || null;
}

function withSyncState(note: Note, op: Operation): Note {
  if (op.state === "sent") return note;
  if (op.state === "failed") return { ...note, syncState: "failed", syncError: op.errorMessage };
  return note.syncState === "failed" ? note : { ...note, syncState: "pending" };
}

function createLocalNote(op: Operation): NoteWithItems {
  const noteId = op.entityId;
  const noteType = op.payload.p_note_type === "UPFRONT" ? "UPFRONT" : "CONSIGNMENT";
  const requested = Array.isArray(op.payload.p_items) ? op.payload.p_items : [];
  const items: NoteItem[] =
    op.context?.items ??
    requested.map((item, index) => ({
      id: localItemId(noteId, index),
      noteId,
      productId: text(item?.product_id),
      productNameSnapshot: "Produk",
      qtyInitial: count(item?.qty),
      qtyPaid: noteType === "UPFRONT" ? count(item?.qty) : 0,
      qtyWithdrawn: 0,
      qtyDamaged: 0,
      factoryPriceSnapshot: 0,
      salesMarginSnapshot: 0,
      storePriceSnapshot: 0,
    }));
  const note: Note = {
    id: noteId,
    storeId: text(op.payload.p_store_id),
    creatorSalesId: op.owner,
    assignedSalesId: op.owner,
    noteType,
    colorStatus: noteType === "UPFRONT" ? "WHITE" : "RED",
    lifecycleStatus: noteType === "UPFRONT" ? "COMPLETED" : "ACTIVE",
    createdAt: op.createdAt,
  };
  return { note: withSyncState(note, op), items };
}

const ITEM_FIELD = {
  RECORD_PAYMENT: "qtyPaid",
  WITHDRAW_CONSIGNMENT: "qtyWithdrawn",
  RECORD_RETURN: "qtyDamaged",
} as const;

function changeNote(entry: NoteWithItems, op: Operation): NoteWithItems {
  if (!(op.opKind in ITEM_FIELD)) return entry;
  const note = withSyncState(entry.note, op);
  // Retur nota bayar di awal diganti barang baru, jadi jumlah di nota tidak berubah.
  if (!counts(op) || note.noteType === "UPFRONT") return { ...entry, note };

  const field = ITEM_FIELD[op.opKind as keyof typeof ITEM_FIELD];
  const qty = count(op.payload.p_qty_paid ?? op.payload.p_qty);
  const items = entry.items.map((item) =>
    item.id === op.payload.p_note_item_id
      ? { ...item, [field]: item[field] + Math.min(qty, calculateRemainingConsignment(item)) }
      : item
  );
  return {
    items,
    note: {
      ...note,
      colorStatus: deriveNoteColorStatus(note.noteType, items),
      lifecycleStatus: deriveNoteLifecycleStatus(note.lifecycleStatus, note.noteType, items),
    },
  };
}

export function applyToNotes(
  base: readonly NoteWithItems[],
  operations: readonly Operation[],
  options: { includeNew: boolean } = { includeNew: true }
): NoteWithItems[] {
  const notes = new Map(base.map((entry) => [entry.note.id, entry]));
  const created: string[] = [];
  for (const op of operations) {
    const noteId = operationNoteId(op);
    if (!noteId) continue;
    const existing = notes.get(noteId);
    if (op.opKind === "CREATE_NOTE") {
      if (!existing && options.includeNew) {
        notes.set(noteId, createLocalNote(op));
        created.unshift(noteId);
      }
    } else if (existing) {
      notes.set(noteId, changeNote(existing, op));
    }
  }
  return [...created, ...base.map((entry) => entry.note.id)].map((id) => notes.get(id)!);
}

function createLocalPayment(op: Operation, item: NoteItem, id: string, qtyPaid: number): NotePayment {
  return {
    id,
    noteId: operationNoteId(op) ?? "",
    noteItemId: item.id,
    qtyPaid,
    amountReceived: qtyPaid * item.storePriceSnapshot,
    factoryAmount: qtyPaid * item.factoryPriceSnapshot,
    salesAmount: qtyPaid * item.salesMarginSnapshot,
    receivedBy: op.owner,
    settlementId: null,
    paidAt: op.createdAt,
    createdAt: op.createdAt,
    syncState: op.state === "sent" ? undefined : op.state,
  };
}

function paymentsFrom(op: Operation): NotePayment[] {
  if (op.opKind === "RECORD_PAYMENT" && op.context?.item) {
    return [createLocalPayment(op, op.context.item, op.entityId, count(op.payload.p_qty_paid))];
  }
  if (op.opKind === "CREATE_NOTE" && op.payload.p_note_type === "UPFRONT") {
    return (op.context?.items ?? []).map((item) => createLocalPayment(op, item, item.id, item.qtyInitial));
  }
  return [];
}

export function applyToNoteDetail(base: NoteDetail, operations: readonly Operation[]): NoteDetail {
  const own = operations.filter((op) => operationNoteId(op) === base.note.id);
  const [entry] = applyToNotes([base], own);
  const paymentIds = new Set(base.payments.map((p) => p.id));
  const returnIds = new Set(base.returns.map((r) => r.id));
  const payments = own
    .filter((op) => counts(op))
    .flatMap(paymentsFrom)
    .filter((p) => !paymentIds.has(p.id));
  const returns = own
    .filter((op) => counts(op) && op.opKind === "RECORD_RETURN" && !returnIds.has(op.entityId))
    .map(
      (op): ReturnRecord => ({
        id: op.entityId,
        noteId: base.note.id,
        noteItemId: text(op.payload.p_note_item_id),
        storeId: base.note.storeId,
        salesId: op.owner,
        qty: count(op.payload.p_qty),
        reason: text(op.payload.p_reason),
        resolution: base.note.noteType === "UPFRONT" ? "REPLACE_GOOD" : "PRODUCTION_LOSS",
        createdAt: op.createdAt,
        syncState: op.state === "pending" ? "pending" : undefined,
      })
    );
  return {
    note: entry.note,
    items: entry.items,
    payments: [...payments.reverse(), ...base.payments],
    returns: [...returns.reverse(), ...base.returns],
  };
}

export function applyToInventory(
  base: readonly SalesInventory[],
  operations: readonly Operation[]
): SalesInventory[] {
  const rows = base.map((row) => ({ ...row }));
  const change = (op: Operation, productId: string, good: number, damaged = 0) => {
    if (!productId) return;
    let row = rows.find((r) => r.salesId === op.owner && r.productId === productId);
    if (!row) {
      row = { salesId: op.owner, productId, goodQty: 0, damagedQty: 0, updatedAt: op.createdAt };
      rows.push(row);
    }
    row.goodQty = Math.max(0, row.goodQty + good);
    row.damagedQty = Math.max(0, row.damagedQty + damaged);
  };

  for (const op of operations) {
    if (!counts(op)) continue;
    const qty = count(op.payload.p_qty);
    const itemProductId = op.context?.item?.productId ?? "";
    switch (op.opKind) {
      case "SALES_PICKUP":
        change(op, text(op.payload.p_product_id), qty);
        break;
      case "SALES_RETURN_WAREHOUSE":
        change(op, text(op.payload.p_product_id), -qty);
        break;
      case "CREATE_NOTE":
        for (const item of Array.isArray(op.payload.p_items) ? op.payload.p_items : []) {
          change(op, text(item?.product_id), -count(item?.qty));
        }
        break;
      case "WITHDRAW_CONSIGNMENT":
        change(op, itemProductId, qty);
        break;
      case "RECORD_RETURN":
        change(op, itemProductId, op.context?.noteType === "UPFRONT" ? -qty : 0, qty);
        break;
    }
  }
  return rows;
}

export function applyToProducts(base: readonly Product[], operations: readonly Operation[]): Product[] {
  const delta = new Map<string, number>();
  for (const op of operations) {
    if (!counts(op) || (op.opKind !== "SALES_PICKUP" && op.opKind !== "SALES_RETURN_WAREHOUSE")) continue;
    const productId = text(op.payload.p_product_id);
    const qty = count(op.payload.p_qty) * (op.opKind === "SALES_PICKUP" ? -1 : 1);
    delta.set(productId, (delta.get(productId) ?? 0) + qty);
  }
  return base.map((p) => ({ ...p, warehouseStock: Math.max(0, p.warehouseStock + (delta.get(p.id) ?? 0)) }));
}

/** Pembayaran yang belum disetor. Setoran di antrean menutup semua pembayaran sebelumnya. */
export function applyToUnsettledPayments(
  base: readonly NotePayment[],
  operations: readonly Operation[]
): NotePayment[] {
  let payments = [...base];
  for (const op of operations) {
    if (!counts(op)) continue;
    if (op.opKind === "SUBMIT_SETTLEMENT") {
      payments = [];
      continue;
    }
    const known = new Set(payments.map((p) => p.id));
    payments = [...paymentsFrom(op).filter((p) => !known.has(p.id)), ...payments];
  }
  return payments;
}

export function applyToSettlements(
  base: readonly Settlement[],
  operations: readonly Operation[]
): Settlement[] {
  const known = new Set(base.map((s) => s.id));
  const created = operations
    .filter((op) => op.opKind === "SUBMIT_SETTLEMENT" && !known.has(op.entityId))
    .map(
      (op): Settlement => ({
        id: op.entityId,
        salesId: op.owner,
        settlementDate: op.createdAt,
        expectedCash: op.context?.expectedCash ?? count(op.payload.p_submitted_cash),
        submittedCash: count(op.payload.p_submitted_cash),
        expectedGoodStock: op.context?.expectedGoodStock ?? count(op.payload.p_submitted_good_stock),
        submittedGoodStock: count(op.payload.p_submitted_good_stock),
        submittedDamagedStock: count(op.payload.p_submitted_damaged_stock),
        discrepancyNote: text(op.payload.p_discrepancy_note) || undefined,
        status: "PENDING",
        createdAt: op.createdAt,
        syncState: op.state === "sent" ? undefined : op.state,
      })
    );
  return [...created.reverse(), ...base];
}
