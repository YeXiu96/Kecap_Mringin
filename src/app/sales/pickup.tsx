import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { BlueHeader, FormSheetModal, SalesBottomNav, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, formatShortDate, formatShortTime, WireframeTheme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import {
  LOW_WAREHOUSE_STOCK_THRESHOLD,
  notifyLowStockIfNeeded,
  notifyOwnersRemote,
} from "@/lib/notificationService";
import { canCancelStockMovement, localDateKey } from "@/services/domainRules";
import {
  cancelStockMovementSameDay,
  fetchProducts,
  fetchSalesInventory,
  fetchStockMovements,
  salesPickupStock,
  salesReturnToWarehouse,
  subscribeProducts,
  subscribeSalesInventory,
  subscribeStockMovements,
} from "@/services/inventoryService";
import { Product, SalesInventory, StockMovement } from "@/types/domain";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

export default function SalesPickupScreen() {
  const { profile } = useAuth();
  const [mode, setMode] = useState<"pickup" | "return">("pickup");
  const [showHistory, setShowHistory] = useState(false);
  const [dateFilter, setDateFilter] = useState("");

  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<SalesInventory[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [qty, setQty] = useState<number>(1);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async (force = false) => {
    if (!profile) return;
    try {
      const [prods, inv, movs] = await Promise.all([
        fetchProducts({ force }),
        fetchSalesInventory(profile.id, { force }),
        fetchStockMovements({ salesId: profile.id, limit: 120, force }),
      ]);
      setProducts(prods);
      setInventory(inv);
      setMovements(movs);
      setSelectedProductId((prev) => (prev && prods.some((p) => p.id === prev) ? prev : ""));
    } catch (err: any) {
      console.warn("Gagal memuat data pickup:", err?.message);
    }
  }, [profile]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      const u1 = subscribeProducts((p) => setProducts([...p]));
      const u2 = subscribeSalesInventory((i) => setInventory([...i]));
      const u3 = subscribeStockMovements((m) => setMovements([...m]));
      return () => {
        u1();
        u2();
        u3();
      };
    }, [loadData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData(true);
    } finally {
      setRefreshing(false);
    }
  };

  const salesQtyMap = useMemo(() => new Map(inventory.map((i) => [i.productId, i.goodQty])), [inventory]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);
  const selectedProduct = useMemo(
    () => (selectedProductId ? products.find((p) => p.id === selectedProductId) ?? null : null),
    [products, selectedProductId]
  );

  const salesGood = selectedProduct ? salesQtyMap.get(selectedProduct.id) ?? 0 : 0;
  const warehouseStock = selectedProduct?.warehouseStock ?? 0;
  const maxAvailable = mode === "pickup" ? warehouseStock : salesGood;
  const effectiveQty = maxAvailable > 0 ? Math.min(qty, maxAvailable) : 0;

  const ownHistory = useMemo(() => {
    return movements.filter((m) => {
      if (m.movementType !== "SALES_PICKUP" && m.movementType !== "SALES_RETURN_WAREHOUSE") return false;
      if (dateFilter.trim() && !localDateKey(m.createdAt).startsWith(dateFilter.trim())) return false;
      return true;
    });
  }, [dateFilter, movements]);

  const adjustQty = (delta: number) => {
    setQty((prev) => Math.max(1, Math.min(maxAvailable || 1, prev + delta)));
  };

  const handleConfirm = async () => {
    if (!profile || !selectedProduct || effectiveQty <= 0) return;
    setSubmitting(true);
    try {
      const res =
        mode === "pickup"
          ? await salesPickupStock({ productId: selectedProduct.id, qty: effectiveQty, salesId: profile.id })
          : await salesReturnToWarehouse({ productId: selectedProduct.id, qty: effectiveQty, salesId: profile.id });

      setQty(1);
      const salesName = profile.fullName || "Sales";
      if (mode === "pickup") {
        // Kirim remote push ke HP Owner (bukan ke HP Sales sendiri)
        void notifyOwnersRemote(
          "Sales Ambil Stok",
          `${salesName} mengambil ${effectiveQty} botol ${selectedProduct.name} dari gudang.`,
          "/owner/history"
        );
        const remainingWarehouse = Math.max(0, warehouseStock - effectiveQty);
        if (remainingWarehouse <= LOW_WAREHOUSE_STOCK_THRESHOLD) {
          void notifyOwnersRemote(
            "Peringatan Stok Gudang Rendah",
            `${selectedProduct.name} tersisa ${remainingWarehouse} botol setelah diambil ${salesName}.`,
            "/owner/products"
          );
        }
      } else {
        // Kirim remote push ke HP Owner
        void notifyOwnersRemote(
          "Sales Kembalikan Stok",
          `${salesName} mengembalikan ${effectiveQty} botol ${selectedProduct.name} ke gudang.`,
          "/owner/history"
        );
        // Cek stok bawaan sales secara real-time setelah pengembalian
        const remainingSalesStock = Math.max(0, salesGood - effectiveQty);
        void notifyLowStockIfNeeded({
          role: "sales",
          items: [{ name: selectedProduct.name, qty: remainingSalesStock }],
        });
      }
      showMsg(
        res.queued ? "Tersimpan di HP" : "Berhasil",
        res.queued
          ? `${mode === "pickup" ? "Pengambilan" : "Pengembalian"} ${effectiveQty} botol ${selectedProduct.name} belum terkirim dan akan dikirim otomatis saat ada sinyal.`
          : `${mode === "pickup" ? "Berhasil mengambil" : "Berhasil mengembalikan"} ${effectiveQty} botol ${selectedProduct.name}.`
      );
    } catch (err: any) {
      showMsg("Gagal", err?.message || "Tidak dapat memproses stok.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelMovement = async (mov: StockMovement) => {
    if (!profile) return;
    try {
      await cancelStockMovementSameDay(mov.id, "Salah input", profile.id);
      showMsg("Dibatalkan", "Salah input berhasil dibatalkan dan tetap tercatat di riwayat.");
    } catch (err: any) {
      showMsg("Gagal Membatalkan", err?.message || "Tidak dapat membatalkan catatan.");
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title={showHistory ? "Riwayat Pickup Saya" : "Pickup Barang"}
        subtitle={
          showHistory
            ? "Ambil & kembalikan barang milik sendiri"
            : "Ambil bawaan atau kembalikan sisa"
        }
        showBack
        actions={[
          {
            icon: showHistory ? "inventory" : "history",
            label: showHistory ? "Form Pickup" : "Riwayat Pickup",
            onPress: () => setShowHistory((prev) => !prev),
          },
        ]}
      />
      <SheetBody>
        {showHistory ? (
          <FlatList
            data={ownHistory}
            keyExtractor={(item) => item.id}
            contentContainerStyle={s.listContent}
            contentInsetAdjustmentBehavior="automatic"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
            ListHeaderComponent={
              <TextInput
                style={s.dateInput}
                placeholder="Filter tanggal (YYYY-MM-DD), mis. 2026-12-25"
                placeholderTextColor={C.muted}
                value={dateFilter}
                onChangeText={setDateFilter}
              />
            }
            renderItem={({ item }) => {
              const isReturn = item.movementType === "SALES_RETURN_WAREHOUSE";
              const isCancelled = Boolean(item.cancelledAt);
              const canCancel = canCancelStockMovement(profile, item);
              return (
                <View style={s.card}>
                  <View style={s.rowBetween}>
                    <View style={s.leftRow}>
                      <View
                        style={[
                          s.circleIcon,
                          isCancelled
                            ? { backgroundColor: C.outline }
                            : isReturn
                              ? { backgroundColor: C.successBg }
                              : { backgroundColor: C.primaryContainer },
                        ]}
                      >
                        <AppIcon
                          name="truck"
                          size={18}
                          color={isCancelled ? C.muted : isReturn ? C.success : C.primary}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[s.title, isCancelled && s.strike]}>
                          {productMap.get(item.productId) ?? "Produk"}
                        </Text>
                        <Text style={s.sub}>
                          {formatShortDate(item.createdAt)} {formatShortTime(item.createdAt)}
                          {isCancelled ? " • Dibatalkan" : ""}
                        </Text>
                      </View>
                    </View>
                    <View
                      style={[
                        s.pill,
                        isCancelled
                          ? { backgroundColor: C.outline }
                          : isReturn
                            ? { backgroundColor: C.successBg }
                            : { backgroundColor: C.primaryContainer },
                      ]}
                    >
                      <Text
                        style={[
                          s.pillText,
                          isCancelled
                            ? { color: C.muted }
                            : isReturn
                              ? { color: C.success }
                              : { color: C.primary },
                        ]}
                      >
                        {isCancelled ? "Batal" : isReturn ? `Kembali ${item.qty}` : `Ambil ${item.qty}`}
                      </Text>
                    </View>
                  </View>
                  {canCancel && (
                    <Pressable onPress={() => void handleCancelMovement(item)} style={s.cancelBtn}>
                      <Text style={s.cancelBtnText}>Batalkan Salah Input (Hari Ini)</Text>
                    </Pressable>
                  )}
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={s.emptyBox}>
                <Text style={s.emptyText}>Belum ada riwayat pengambilan atau pengembalian.</Text>
              </View>
            }
          />
        ) : (
          <ScrollView
            contentContainerStyle={s.scrollContent}
            contentInsetAdjustmentBehavior="automatic"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
            showsVerticalScrollIndicator={false}
          >
            {/* Segmented Pill sesuai wireframes/Sales/pickup_barang */}
            <View style={s.tabBar}>
              <Pressable
                onPress={() => {
                  setMode("pickup");
                  setQty(1);
                }}
                style={[s.tabBtn, mode === "pickup" && s.tabBtnActive]}
              >
                <Text style={[s.tabText, mode === "pickup" && s.tabTextActive]}>Ambil Barang</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setMode("return");
                  setQty(1);
                }}
                style={[s.tabBtn, mode === "return" && s.tabBtnActive]}
              >
                <Text style={[s.tabText, mode === "return" && s.tabTextActive]}>Kembalikan</Text>
              </Pressable>
            </View>

            {products.length === 0 ? (
              <View style={s.emptyBox}>
                <Text style={s.emptyText}>
                  Belum ada produk aktif di gudang. Minta Owner menambahkan produk terlebih dahulu di menu Stok.
                </Text>
              </View>
            ) : (
              <>
                {/* 1. Kartu Pilih Produk */}
                <View style={s.card}>
                  <View style={s.cardHeaderRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.primaryContainer }]}>
                      <AppIcon name="inventory" size={18} color={C.primary} />
                    </View>
                    <Text style={s.title}>Pilih Produk</Text>
                  </View>
                  <Pressable onPress={() => setProductPickerOpen(true)} style={s.dropdownPill}>
                    <Text
                      style={[s.dropdownText, !selectedProduct && { color: C.muted }]}
                      numberOfLines={1}
                    >
                      {selectedProduct
                        ? `${selectedProduct.name} ${selectedProduct.sizeMl} ml`
                        : "- Pilih Barang -"}
                    </Text>
                    <AppIcon name="chevron-down" size={22} color={C.muted} />
                  </Pressable>
                </View>

                {/* 2. Kartu Stepper Besar */}
                <View style={s.card}>
                  <View style={s.cardHeaderRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.warningBg }]}>
                      <AppIcon name="truck" size={18} color={C.onWarning} />
                    </View>
                    <Text style={s.title}>
                      {mode === "pickup" ? "Jumlah Diambil dari Gudang" : "Jumlah Dikembalikan ke Gudang"}
                    </Text>
                  </View>
                  <View style={s.bigStepper}>
                    <Pressable onPress={() => adjustQty(-1)} style={s.bigStepBtn}>
                      <Text style={s.bigStepSymbol}>−</Text>
                    </Pressable>
                    <View style={s.bigQtyWrap}>
                      <Text style={s.bigQtyNum}>{effectiveQty}</Text>
                      <Text style={s.bigQtyUnit}>botol</Text>
                    </View>
                    <Pressable onPress={() => adjustQty(1)} style={s.bigStepBtn}>
                      <Text style={s.bigStepSymbol}>+</Text>
                    </Pressable>
                  </View>
                </View>

                {/* 3. Kartu Ringkasan 3 Baris */}
                <View style={s.card}>
                  <View style={s.summaryRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.primaryContainer }]}>
                      <AppIcon name="inventory" size={18} color={C.primary} />
                    </View>
                    <Text style={s.summaryLabel}>Stok Bawaan Saat Ini</Text>
                    <Text style={s.summaryVal}>{salesGood} botol</Text>
                  </View>

                  <View style={s.summaryRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.successBg }]}>
                      <AppIcon name="truck" size={18} color={C.success} />
                    </View>
                    <Text style={s.summaryLabel}>
                      {mode === "pickup" ? "Diambil dari Gudang" : "Dikembalikan ke Gudang"}
                    </Text>
                    <Text style={[s.summaryVal, { color: C.success }]}>
                      {mode === "pickup" ? `+${effectiveQty}` : `-${effectiveQty}`} botol
                    </Text>
                  </View>

                  <View style={s.summaryRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.warningBg }]}>
                      <AppIcon name="store" size={18} color={C.onWarning} />
                    </View>
                    <Text style={s.summaryLabel}>Sisa Stok Gudang</Text>
                    <Text style={s.summaryVal}>
                      {mode === "pickup"
                        ? Math.max(0, warehouseStock - effectiveQty)
                        : warehouseStock + effectiveQty}{" "}
                      botol
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => void handleConfirm()}
                  disabled={submitting || effectiveQty <= 0}
                  style={[
                    s.confirmBtn,
                    mode === "return" && { backgroundColor: C.success },
                    (submitting || effectiveQty <= 0) && { opacity: 0.45 },
                  ]}
                >
                  <Text style={s.confirmBtnText}>
                    {submitting
                      ? "Memproses..."
                      : mode === "pickup"
                        ? "Konfirmasi Ambil Barang"
                        : "Konfirmasi Kembalikan"}
                  </Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        )}
      </SheetBody>
      <FormSheetModal visible={productPickerOpen} onClose={() => setProductPickerOpen(false)}>
        <View style={s.pickerSheet}>
          <Text style={s.pickerTitle}>Pilih Produk</Text>
          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }}>
            {products.map((prod) => {
              const active = prod.id === selectedProduct?.id;
              const carried = salesQtyMap.get(prod.id) ?? 0;
              return (
                <Pressable
                  key={prod.id}
                  onPress={() => {
                    setSelectedProductId(prod.id);
                    setQty(1);
                    setProductPickerOpen(false);
                  }}
                  style={[s.pickerOption, active && s.pickerOptionActive]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[s.pickerOptionName, active && { color: C.primary }]}>
                      {prod.name} {prod.sizeMl} ml
                    </Text>
                    <Text style={s.sub}>
                      Gudang: {prod.warehouseStock} btl • Bawaan Anda: {carried} btl
                    </Text>
                  </View>
                  {active ? <AppIcon name="check" size={20} color={C.primary} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable onPress={() => setProductPickerOpen(false)} style={s.pickerCloseBtn}>
            <Text style={s.pickerCloseText}>Tutup</Text>
          </Pressable>
        </View>
      </FormSheetModal>

      <SalesBottomNav active="beranda" />
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  scrollContent: {
    padding: 16,
    paddingBottom: 28,
    gap: 14,
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: C.card,
    borderRadius: 9999,
    padding: 4,
    borderWidth: 1,
    borderColor: C.outline,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 9999,
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: C.primary,
  },
  tabText: {
    fontSize: 13,
    fontFamily: FontFamily.headingSemiBold,
    color: C.muted,
  },
  tabTextActive: {
    color: C.onPrimary,
    fontFamily: FontFamily.headingBold,
  },
  dateInput: {
    backgroundColor: C.card,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: C.outline,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    fontFamily: FontFamily.bodyRegular,
    color: C.onSurface,
    marginBottom: 4,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 12,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  leftRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  circleIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  sub: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 2,
  },
  dropdownPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: C.surface,
    borderRadius: 9999,
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 10,
  },
  dropdownText: {
    flex: 1,
    fontSize: 14,
    fontFamily: FontFamily.bodyMedium,
    color: C.onSurface,
  },
  pickerSheet: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: C.card,
    padding: 20,
    gap: 12,
  },
  pickerTitle: {
    fontSize: 17,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  pickerOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 13,
    borderRadius: 14,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
  },
  pickerOptionActive: {
    backgroundColor: C.primaryContainer,
    borderColor: C.primary,
  },
  pickerOptionName: {
    fontSize: 14,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  pickerCloseBtn: {
    paddingVertical: 12,
    borderRadius: 9999,
    backgroundColor: C.surface,
    alignItems: "center",
  },
  pickerCloseText: {
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
    color: C.muted,
  },
  bigStepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: C.surface,
    borderRadius: 9999,
    padding: 6,
  },
  bigStepBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.outline,
    justifyContent: "center",
    alignItems: "center",
  },
  bigStepSymbol: {
    fontSize: 22,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
  },
  bigQtyWrap: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
  },
  bigQtyNum: {
    fontSize: 26,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  bigQtyUnit: {
    fontSize: 14,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  summaryLabel: {
    flex: 1,
    fontSize: 13,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  summaryVal: {
    fontSize: 14,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  confirmBtn: {
    backgroundColor: C.primary,
    borderRadius: 9999,
    paddingVertical: 15,
    alignItems: "center",
  },
  confirmBtnText: {
    color: C.onPrimary,
    fontSize: 15,
    fontFamily: FontFamily.headingBold,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9999,
  },
  pillText: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    fontVariant: ["tabular-nums"],
  },
  strike: {
    textDecorationLine: "line-through",
    color: C.muted,
  },
  cancelBtn: {
    alignSelf: "flex-start",
    backgroundColor: C.errorBg,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
  },
  cancelBtnText: {
    color: C.error,
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  emptyBox: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: C.outline,
  },
  emptyText: {
    color: C.muted,
    fontSize: 13,
    fontFamily: FontFamily.bodyRegular,
    textAlign: "center",
  },
});
