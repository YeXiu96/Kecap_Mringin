export interface OrderRequest {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  promoCode?: string;
}

export type OrderStatus = "CONFIRMED" | "COMPLETED" | "CANCELLED" | "FAILED";

export interface OrderReceipt {
  orderId: string;
  userId?: string;
  productName: string;
  quantity: number;
  remainingStock: number;
  subtotal: number;
  discountAmount: number;
  finalPrice: number;
  status: OrderStatus;
  timestamp: string;
  createdAt?: string;
  notes?: string;
  /** Terisi jika ada perubahan yang belum diterima server. */
  syncState?: "pending" | "failed";
}

export interface PromoDiscount {
  code: string;
  discountPercent: number;
  description: string;
}

