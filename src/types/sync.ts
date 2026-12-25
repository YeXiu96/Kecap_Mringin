import type { NoteItem, NoteType } from "@/types/domain";

export type SyncState = "pending" | "failed";

/** Data lokal untuk menampilkan perubahan yang belum terkirim. Tidak ikut dikirim ke server. */
export interface OperationContext {
  noteType?: NoteType;
  /** Isi nota beserta harga saat nota dibuat (CREATE_NOTE). */
  items?: NoteItem[];
  /** Item nota yang dibayar, ditarik, atau diretur. */
  item?: NoteItem;
  /** Nilai seharusnya saat setoran dibuat (SUBMIT_SETTLEMENT). */
  expectedCash?: number;
  expectedGoodStock?: number;
}
