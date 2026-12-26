import { Note, NoteColorStatus, NoteItem, NoteLifecycleStatus, Profile, StockMovement } from "@/types/domain";

export type NoteItemBalanceInput = Pick<
  NoteItem,
  "qtyInitial" | "qtyPaid" | "qtyWithdrawn" | "qtyDamaged"
>;

/** Sisa titipan = qty_initial - qty_paid - qty_withdrawn - qty_damaged (botol rusak tidak ditagih). */
export function calculateRemainingConsignment(item: NoteItemBalanceInput): number {
  const remaining = item.qtyInitial - item.qtyPaid - item.qtyWithdrawn - item.qtyDamaged;
  return Math.max(0, remaining);
}

/** Nota COMPLETED hanya jika sisa titipan seluruh item = 0. */
export function isNoteCompleted(items: readonly NoteItemBalanceInput[]): boolean {
  if (items.length === 0) return false;
  return items.every((item) => calculateRemainingConsignment(item) === 0);
}

/**
 * Sesuai ALUR_TERBARU.md Bagian 5:
 * - UPFRONT selalu WHITE.
 * - CONSIGNMENT berubah menjadi WHITE setelah pembayaran pertama (qtyPaid > 0),
 *   atau jika seluruh item sudah habis (sisa = 0). Namun WHITE belum berarti COMPLETED!
 */
export function deriveNoteColorStatus(
  noteType: Note["noteType"],
  items: readonly NoteItemBalanceInput[]
): NoteColorStatus {
  if (noteType === "UPFRONT") return "WHITE";
  const hasAnyPayment = items.some((item) => item.qtyPaid > 0);
  if (hasAnyPayment || isNoteCompleted(items)) return "WHITE";
  return "RED";
}

export function deriveNoteLifecycleStatus(
  currentStatus: NoteLifecycleStatus,
  noteType: Note["noteType"],
  items: readonly NoteItemBalanceInput[]
): NoteLifecycleStatus {
  if (currentStatus === "CANCELLED") return "CANCELLED";
  if (noteType === "UPFRONT") return "COMPLETED";
  return isNoteCompleted(items) ? "COMPLETED" : "ACTIVE";
}

export function canAccessOwnerFeature(profile: Profile | null): boolean {
  return Boolean(profile && profile.isActive && profile.role === "owner");
}

export function canAccessSalesFeature(profile: Profile | null): boolean {
  return Boolean(profile && profile.isActive && profile.role === "sales");
}

/** Isi nota hanya boleh diubah oleh pembuatnya saat nota masih aktif (owner juga diizinkan jika perlu koreksi). */
export function canEditNoteContent(
  profile: Profile | null,
  note: Pick<Note, "creatorSalesId" | "lifecycleStatus">
): boolean {
  if (!profile || !profile.isActive) return false;
  if (note.lifecycleStatus === "CANCELLED") return false;
  if (profile.role === "owner") return true;
  return note.creatorSalesId === profile.id && note.lifecycleStatus === "ACTIVE";
}

/**
 * Sales pembuat atau sales pengganti yang ditugaskan owner boleh mencatat pembayaran, penarikan, dan retur.
 * Owner tidak: uang dan botolnya akan tercatat atas nama owner, yang tidak pernah menyetor.
 */
export function canAddNotePayment(
  profile: Profile | null,
  note: Pick<Note, "creatorSalesId" | "assignedSalesId" | "lifecycleStatus" | "noteType">
): boolean {
  if (!profile || !profile.isActive) return false;
  if (note.noteType !== "CONSIGNMENT" || note.lifecycleStatus !== "ACTIVE") return false;
  if (profile.role === "owner") return false;
  return note.creatorSalesId === profile.id || note.assignedSalesId === profile.id;
}

/** Retur juga berlaku untuk nota bayar di awal yang sudah selesai (barangnya ditukar). */
export function canRecordReturn(
  profile: Profile | null,
  note: Pick<Note, "creatorSalesId" | "assignedSalesId" | "lifecycleStatus" | "noteType">
): boolean {
  if (!profile || !profile.isActive || profile.role === "owner") return false;
  if (note.lifecycleStatus === "CANCELLED") return false;
  if (note.noteType === "CONSIGNMENT" && note.lifecycleStatus !== "ACTIVE") return false;
  return note.creatorSalesId === profile.id || note.assignedSalesId === profile.id;
}

/** Nota yang sudah dibayar atau sudah masuk setoran hanya bisa dibatalkan oleh owner. */
export function canCancelNote(
  profile: Profile | null,
  note: Pick<Note, "creatorSalesId" | "lifecycleStatus">,
  hasPaymentsOrSettlement: boolean
): boolean {
  if (!profile || !profile.isActive) return false;
  if (note.lifecycleStatus === "CANCELLED") return false;
  if (profile.role === "owner") return true;
  if (hasPaymentsOrSettlement) return false;
  return note.creatorSalesId === profile.id;
}

/** Tanggal YYYY-MM-DD menurut jam HP. toISOString() memakai UTC, jadi sebelum 07.00 WIB masih tanggal kemarin. */
export function localDateKey(iso: string | Date = new Date()): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Membandingkan apakah dua ISO timestamp berada pada tanggal kalender lokal yang sama. */
export function isSameCalendarDay(isoA: string, isoB: string = new Date().toISOString()): boolean {
  const a = new Date(isoA);
  const b = new Date(isoB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Salah input pickup/return gudang boleh dibatalkan di hari yang sama oleh pembuatnya (atau owner). */
export function canCancelStockMovement(
  profile: Profile | null,
  movement: Pick<StockMovement, "movementType" | "salesId" | "createdBy" | "createdAt" | "cancelledAt">,
  nowIso?: string
): boolean {
  if (!profile || !profile.isActive) return false;
  if (movement.cancelledAt) return false;
  if (movement.movementType !== "SALES_PICKUP" && movement.movementType !== "SALES_RETURN_WAREHOUSE") {
    return false;
  }
  if (!isSameCalendarDay(movement.createdAt, nowIso)) return false;
  if (profile.role === "owner") return true;
  return movement.salesId === profile.id || movement.createdBy === profile.id;
}
