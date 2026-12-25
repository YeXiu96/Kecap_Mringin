import { calculateRemainingConsignment } from "@/services/domainRules";
import { NoteItem, NotePayment, NoteType, Product, ReturnResolution, SalesInventory } from "@/types/domain";

export interface ItemAmounts {
  storeBill: number;
  factoryAmount: number;
  salesAmount: number;
}

export interface NoteTotals {
  totalQty: number;
  totalStoreBill: number;
  totalFactoryAmount: number;
  totalSalesAmount: number;
}

export interface RequestedDistributionItem {
  productId: string;
  qty: number;
}

/** Menghitung tagihan toko, setoran owner, dan bagian sales untuk sejumlah botol. */
export function calculateItemAmounts(
  qty: number,
  factoryPrice: number,
  salesMargin: number,
  storePrice: number
): ItemAmounts {
  if (qty < 0) throw new Error("Jumlah botol tidak boleh negatif.");
  return {
    storeBill: qty * storePrice,
    factoryAmount: qty * factoryPrice,
    salesAmount: qty * salesMargin,
  };
}

export function calculateNoteTotals(
  items: readonly Pick<
    NoteItem,
    "qtyInitial" | "factoryPriceSnapshot" | "salesMarginSnapshot" | "storePriceSnapshot"
  >[]
): NoteTotals {
  return items.reduce<NoteTotals>(
    (acc, item) => {
      const amounts = calculateItemAmounts(
        item.qtyInitial,
        item.factoryPriceSnapshot,
        item.salesMarginSnapshot,
        item.storePriceSnapshot
      );
      return {
        totalQty: acc.totalQty + item.qtyInitial,
        totalStoreBill: acc.totalStoreBill + amounts.storeBill,
        totalFactoryAmount: acc.totalFactoryAmount + amounts.factoryAmount,
        totalSalesAmount: acc.totalSalesAmount + amounts.salesAmount,
      };
    },
    { totalQty: 0, totalStoreBill: 0, totalFactoryAmount: 0, totalSalesAmount: 0 }
  );
}

/** Mutasi stok Gudang -> Sales (pure & immutable). */
export function applyWarehouseToSales(
  warehouseStock: number,
  salesGoodQty: number,
  qty: number
): { warehouseStock: number; salesGoodQty: number } {
  if (qty <= 0) throw new Error("Jumlah pengambilan minimal 1 botol.");
  if (warehouseStock < qty) {
    throw new Error(`Stok gudang tidak mencukupi (tersedia ${warehouseStock}, diminta ${qty}).`);
  }
  return {
    warehouseStock: warehouseStock - qty,
    salesGoodQty: salesGoodQty + qty,
  };
}

/** Mutasi stok Sales -> Gudang saat sales mengembalikan sisa barang (pure & immutable). */
export function applySalesReturnToWarehouse(
  warehouseStock: number,
  salesGoodQty: number,
  qty: number
): { warehouseStock: number; salesGoodQty: number } {
  if (qty <= 0) throw new Error("Jumlah pengembalian minimal 1 botol.");
  if (salesGoodQty < qty) {
    throw new Error(`Stok bawaan sales tidak mencukupi (tersedia ${salesGoodQty}, diminta ${qty}).`);
  }
  return {
    warehouseStock: warehouseStock + qty,
    salesGoodQty: salesGoodQty - qty,
  };
}

/** Mutasi stok Sales -> Toko saat distribusi (pure & immutable). */
export function applyDistributionStock(
  salesGoodQty: number,
  qty: number
): { salesGoodQty: number } {
  if (qty <= 0) throw new Error("Jumlah distribusi minimal 1 botol.");
  if (salesGoodQty < qty) {
    throw new Error(`Stok bawaan sales tidak mencukupi (tersedia ${salesGoodQty}, diminta ${qty}).`);
  }
  return { salesGoodQty: salesGoodQty - qty };
}

/** Menyalin harga master produk ke item nota agar perubahan harga di masa depan tidak mengubah nota lama. */
export function buildNoteSnapshotItems(
  noteId: string,
  productsById: ReadonlyMap<string, Product>,
  requestedItems: readonly RequestedDistributionItem[],
  noteType: NoteType,
  generateId: () => string
): { items: NoteItem[]; upfrontPayments: Omit<NotePayment, "paidAt" | "createdAt">[] } {
  if (requestedItems.length === 0) {
    throw new Error("Nota wajib berisi minimal 1 produk.");
  }

  const items: NoteItem[] = [];
  const upfrontPayments: Omit<NotePayment, "paidAt" | "createdAt">[] = [];

  for (const req of requestedItems) {
    if (req.qty <= 0) throw new Error("Jumlah produk harus lebih dari 0.");
    const product = productsById.get(req.productId);
    if (!product || !product.isActive) {
      throw new Error(`Produk ${req.productId} tidak ditemukan atau tidak aktif.`);
    }

    const itemId = generateId();
    const isUpfront = noteType === "UPFRONT";

    items.push({
      id: itemId,
      noteId,
      productId: product.id,
      productNameSnapshot: product.name,
      qtyInitial: req.qty,
      qtyPaid: isUpfront ? req.qty : 0,
      qtyWithdrawn: 0,
      qtyDamaged: 0,
      factoryPriceSnapshot: product.factoryPrice,
      salesMarginSnapshot: product.salesMargin,
      storePriceSnapshot: product.storePrice,
    });

    if (isUpfront) {
      const amounts = calculateItemAmounts(
        req.qty,
        product.factoryPrice,
        product.salesMargin,
        product.storePrice
      );
      upfrontPayments.push({
        id: generateId(),
        noteId,
        noteItemId: itemId,
        qtyPaid: req.qty,
        amountReceived: amounts.storeBill,
        factoryAmount: amounts.factoryAmount,
        salesAmount: amounts.salesAmount,
        receivedBy: "",
        settlementId: null,
      });
    }
  }

  return { items, upfrontPayments };
}

/** Pembayaran titip jual per note_item (append-only, immutable). */
export function applyConsignmentPayment(
  item: NoteItem,
  qtyPaid: number,
  receivedBy: string,
  paymentId: string,
  nowIso: string
): { item: NoteItem; payment: NotePayment } {
  if (qtyPaid <= 0) throw new Error("Jumlah botol dibayar harus lebih dari 0.");
  const remaining = calculateRemainingConsignment(item);
  if (qtyPaid > remaining) {
    throw new Error(`Jumlah botol dibayar (${qtyPaid}) melebihi sisa titipan (${remaining}).`);
  }

  const amounts = calculateItemAmounts(
    qtyPaid,
    item.factoryPriceSnapshot,
    item.salesMarginSnapshot,
    item.storePriceSnapshot
  );

  return {
    item: { ...item, qtyPaid: item.qtyPaid + qtyPaid },
    payment: {
      id: paymentId,
      noteId: item.noteId,
      noteItemId: item.id,
      qtyPaid,
      amountReceived: amounts.storeBill,
      factoryAmount: amounts.factoryAmount,
      salesAmount: amounts.salesAmount,
      receivedBy,
      settlementId: null,
      paidAt: nowIso,
      createdAt: nowIso,
    },
  };
}

/** Penarikan sisa titipan (boleh sebagian; barang kembali ke stok layak sales). */
export function applyConsignmentWithdrawal(
  item: NoteItem,
  salesGoodQty: number,
  qty: number
): { item: NoteItem; salesGoodQty: number } {
  if (qty <= 0) throw new Error("Jumlah penarikan minimal 1 botol.");
  const remaining = calculateRemainingConsignment(item);
  if (qty > remaining) {
    throw new Error(`Jumlah penarikan (${qty}) melebihi sisa titipan (${remaining}).`);
  }

  return {
    item: { ...item, qtyWithdrawn: item.qtyWithdrawn + qty },
    salesGoodQty: salesGoodQty + qty,
  };
}

/** Retur cacat: UPFRONT ganti dari stok layak sales; CONSIGNMENT kurangi titipan sebagai rusak (tidak ditagih). */
export function applyReturnRecord(
  noteType: NoteType,
  item: NoteItem,
  salesGoodQty: number,
  salesDamagedQty: number,
  qty: number
): {
  item: NoteItem;
  salesGoodQty: number;
  salesDamagedQty: number;
  resolution: ReturnResolution;
} {
  if (qty <= 0) throw new Error("Jumlah retur minimal 1 botol.");

  if (noteType === "UPFRONT") {
    if (qty > item.qtyInitial) {
      throw new Error("Jumlah retur melebihi jumlah barang pada nota.");
    }
    if (salesGoodQty < qty) {
      throw new Error(`Stok layak sales (${salesGoodQty}) tidak cukup untuk mengganti retur (${qty}).`);
    }
    return {
      item: { ...item },
      salesGoodQty: salesGoodQty - qty,
      salesDamagedQty: salesDamagedQty + qty,
      resolution: "REPLACE_GOOD",
    };
  }

  const remaining = calculateRemainingConsignment(item);
  if (qty > remaining) {
    throw new Error(`Jumlah retur titipan (${qty}) melebihi sisa titipan (${remaining}).`);
  }
  return {
    item: { ...item, qtyDamaged: item.qtyDamaged + qty },
    salesGoodQty,
    salesDamagedQty: salesDamagedQty + qty,
    resolution: "PRODUCTION_LOSS",
  };
}

/** Menghitung setoran yang diharapkan dari pembayaran yang belum punya settlementId. */
export function calculateExpectedSettlement(
  payments: readonly Pick<NotePayment, "factoryAmount" | "salesAmount" | "settlementId">[],
  inventories: readonly Pick<SalesInventory, "goodQty" | "damagedQty">[]
): { expectedCash: number; expectedSalesMargin: number; expectedGoodStock: number; expectedDamagedStock: number } {
  const unsettled = payments.filter((p) => !p.settlementId);
  const expectedCash = unsettled.reduce((sum, p) => sum + p.factoryAmount, 0);
  const expectedSalesMargin = unsettled.reduce((sum, p) => sum + p.salesAmount, 0);
  const expectedGoodStock = inventories.reduce((sum, inv) => sum + inv.goodQty, 0);
  const expectedDamagedStock = inventories.reduce((sum, inv) => sum + inv.damagedQty, 0);

  return { expectedCash, expectedSalesMargin, expectedGoodStock, expectedDamagedStock };
}

/**
 * Rumus rekonsiliasi barang saat setoran (Bagian 6 ALUR_TERBARU.md):
 * diambil + ditarik dari toko = diserahkan ke toko + dikembalikan ke gudang + sisa layak jual + rusak
 */
export function reconcileStockFormula(input: {
  takenFromWarehouse: number;
  withdrawnFromStore: number;
  deliveredToStore: number;
  returnedToWarehouse?: number;
  remainingGood: number;
  damaged: number;
}): { leftSide: number; rightSide: number; isBalanced: boolean; diff: number } {
  const leftSide = input.takenFromWarehouse + input.withdrawnFromStore;
  const rightSide =
    input.deliveredToStore +
    (input.returnedToWarehouse ?? 0) +
    input.remainingGood +
    input.damaged;
  return {
    leftSide,
    rightSide,
    isBalanced: leftSide === rightSide,
    diff: rightSide - leftSide,
  };
}

export function reconcileCashFormula(
  expectedCash: number,
  submittedCash: number
): { expectedCash: number; submittedCash: number; isBalanced: boolean; diff: number } {
  return {
    expectedCash,
    submittedCash,
    isBalanced: expectedCash === submittedCash,
    diff: submittedCash - expectedCash,
  };
}
