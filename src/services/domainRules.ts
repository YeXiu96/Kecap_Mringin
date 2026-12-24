import { Note, NoteColorStatus, NoteItem, NoteLifecycleStatus, Profile } from "@/types/domain";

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

export function deriveNoteColorStatus(
  noteType: Note["noteType"],
  items: readonly NoteItemBalanceInput[]
): NoteColorStatus {
  if (noteType === "UPFRONT") return "WHITE";
  return isNoteCompleted(items) ? "WHITE" : "RED";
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

/** Sales pembuat atau sales pengganti yang ditugaskan owner boleh menambah pembayaran (append-only). */
export function canAddNotePayment(
  profile: Profile | null,
  note: Pick<Note, "creatorSalesId" | "assignedSalesId" | "lifecycleStatus" | "noteType">
): boolean {
  if (!profile || !profile.isActive) return false;
  if (note.noteType !== "CONSIGNMENT" || note.lifecycleStatus !== "ACTIVE") return false;
  if (profile.role === "owner") return true;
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
