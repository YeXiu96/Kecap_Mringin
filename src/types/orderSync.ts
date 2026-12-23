import { OrderReceipt, OrderStatus } from "@/types/order";

/** Baris yang dikirim ke tabel `orders` di Supabase. */
export interface OrderRow {
  order_id: string;
  user_id: string;
  product_name: string;
  quantity: number;
  subtotal: number;
  discount_amount: number;
  final_price: number;
  status: OrderStatus;
  created_at: string;
}

export type OutboxChange =
  | { kind: "INSERT"; orderId: string; row: OrderRow }
  | { kind: "UPDATE"; orderId: string; status: OrderStatus }
  | { kind: "DELETE"; orderId: string };

/** `pending` akan dikirim ulang; `failed` ditolak server dan menunggu dicoba lagi oleh user. */
export type OutboxEntry = OutboxChange & { seq: number; state: "pending" | "failed" };

/** Satu perubahan data lokal. Seluruh isinya tersimpan sekaligus atau tidak sama sekali. */
export interface StoreChange {
  putOrders?: OrderReceipt[];
  removeOrderIds?: string[];
  enqueue?: OutboxChange[];
  removeEntries?: number[];
  setEntryState?: { seq: number; state: OutboxEntry["state"] }[];
}
