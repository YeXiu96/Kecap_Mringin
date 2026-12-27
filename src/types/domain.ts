import type { SyncState } from "@/types/sync";

export type UserRole = "owner" | "sales";

export interface Profile {
  readonly id: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface Product {
  readonly id: string;
  name: string;
  variant: string;
  sizeMl: number;
  warehouseStock: number;
  factoryPrice: number;
  salesMargin: number;
  storePrice: number;
  retailPrice: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt: string;
}

export interface Store {
  readonly id: string;
  name: string;
  address: string;
  phone: string;
  mapsUrl?: string;
  photoPath?: string;
  createdBy: string;
  createdAt: string;
}

export interface SalesInventory {
  readonly salesId: string;
  readonly productId: string;
  goodQty: number;
  damagedQty: number;
  updatedAt: string;
}

export type NoteType = "UPFRONT" | "CONSIGNMENT";
export type NoteColorStatus = "WHITE" | "RED";
export type NoteLifecycleStatus = "ACTIVE" | "COMPLETED" | "CANCELLED";

export interface Note {
  readonly id: string;
  storeId: string;
  creatorSalesId: string;
  assignedSalesId: string;
  noteType: NoteType;
  colorStatus: NoteColorStatus;
  lifecycleStatus: NoteLifecycleStatus;
  photoPath?: string;
  cancelReason?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  createdAt: string;
  /** Hanya di HP: ada perubahan yang belum sampai ke server. */
  syncState?: SyncState;
  syncError?: string;
}

export interface NoteItem {
  readonly id: string;
  readonly noteId: string;
  readonly productId: string;
  productNameSnapshot: string;
  qtyInitial: number;
  qtyPaid: number;
  qtyWithdrawn: number;
  qtyDamaged: number;
  factoryPriceSnapshot: number;
  salesMarginSnapshot: number;
  storePriceSnapshot: number;
}

export interface NotePayment {
  readonly id: string;
  readonly noteId: string;
  readonly noteItemId: string;
  qtyPaid: number;
  amountReceived: number;
  factoryAmount: number;
  salesAmount: number;
  receivedBy: string;
  settlementId?: string | null;
  photoPath?: string;
  paidAt: string;
  createdAt: string;
  syncState?: SyncState;
}

export type ReturnResolution = "REPLACE_GOOD" | "PRODUCTION_LOSS";

export interface ReturnRecord {
  readonly id: string;
  readonly noteId: string;
  readonly noteItemId: string;
  readonly storeId: string;
  readonly salesId: string;
  qty: number;
  reason: string;
  resolution: ReturnResolution;
  photoPath?: string;
  createdAt: string;
  syncState?: SyncState;
}

export type SettlementStatus = "PENDING" | "CONFIRMED" | "DISCREPANCY";

export interface Settlement {
  readonly id: string;
  readonly salesId: string;
  settlementDate: string;
  expectedCash: number;
  submittedCash: number;
  expectedGoodStock: number;
  submittedGoodStock: number;
  submittedDamagedStock: number;
  discrepancyNote?: string;
  status: SettlementStatus;
  confirmedBy?: string;
  createdAt: string;
  syncState?: SyncState;
}

export type StockMovementType =
  | "WAREHOUSE_TO_SALES"
  | "WAREHOUSE_RESTOCK"
  | "SALES_PICKUP"
  | "SALES_RETURN_WAREHOUSE"
  | "SALES_PICKUP_CANCELLED"
  | "SALES_RETURN_CANCELLED"
  | "SOLD_UPFRONT"
  | "CONSIGNMENT_OUT"
  | "CONSIGNMENT_SOLD"
  | "CONSIGNMENT_RETURN_GOOD"
  | "RETURN_DAMAGED"
  | "SETTLEMENT_RETURN";

export interface StockMovement {
  readonly id: string;
  readonly productId: string;
  salesId?: string;
  storeId?: string;
  noteId?: string;
  movementType: StockMovementType;
  qty: number;
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
  createdBy: string;
  createdAt: string;
}
