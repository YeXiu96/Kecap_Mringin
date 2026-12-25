import React, { useCallback, useDeferredValue, useMemo, useState } from "react";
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
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { BlueHeader, FormSheetModal, OwnerBottomNav, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, formatRupiah, formatShortDate, formatShortTime, WireframeTheme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { canCancelStockMovement } from "@/services/domainRules";
import {
  cancelStockMovementSameDay,
  fetchActiveSalesAccounts,
  fetchProducts,
  fetchStockMovements,
  subscribeProducts,
  subscribeStockMovements,
  upsertProduct,
} from "@/services/inventoryService";
import { Product, Profile, StockMovement } from "@/types/domain";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

export default function OwnerProductsAndHistoryScreen() {
  const { profile } = useAuth();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [activeTab, setActiveTab] = useState<"produk" | "riwayat">(
    params.tab === "riwayat" ? "riwayat" : "produk"
  );

  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [salesAccounts, setSalesAccounts] = useState<Profile[]>([]);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [selectedSalesId, setSelectedSalesId] = useState<string>("ALL");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [variant, setVariant] = useState("Manis");
  const [sizeMl, setSizeMl] = useState("240");
  const [warehouseStock, setWarehouseStock] = useState("100");
  const [factoryPrice, setFactoryPrice] = useState("8000");
  const [salesMargin, setSalesMargin] = useState("1500");
  const [storePrice, setStorePrice] = useState("9500");
  const [retailPrice, setRetailPrice] = useState("11000");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [prods, movs, accounts] = await Promise.all([
        fetchProducts(),
        fetchStockMovements({ limit: 200 }),
        fetchActiveSalesAccounts(),
      ]);
      setProducts(prods);
      setMovements(movs);
      setSalesAccounts(accounts);
    } catch (err: any) {
      console.warn("Gagal memuat stok/riwayat:", err?.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      const unsubP = subscribeProducts((p) => setProducts([...p]));
      const unsubM = subscribeStockMovements((m) => setMovements([...m]));
      return () => {
        unsubP();
        unsubM();
      };
    }, [loadData])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  }, [loadData]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);
  const salesMap = useMemo(() => new Map(salesAccounts.map((a) => [a.id, a.fullName])), [salesAccounts]);
  const totalWarehouseStock = useMemo(
    () => products.reduce((sum, p) => sum + p.warehouseStock, 0),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.variant.toLowerCase().includes(q) ||
        String(p.sizeMl).includes(q)
    );
  }, [deferredSearch, products]);

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      const isPickupOrReturn =
        m.movementType === "SALES_PICKUP" ||
        m.movementType === "SALES_RETURN_WAREHOUSE" ||
        m.movementType === "WAREHOUSE_TO_SALES";
      if (!isPickupOrReturn) return false;
      if (selectedSalesId !== "ALL" && m.salesId !== selectedSalesId) return false;
      if (dateFilter.trim() && !m.createdAt.startsWith(dateFilter.trim())) return false;
      return true;
    });
  }, [dateFilter, movements, selectedSalesId]);

  const openNewProduct = () => {
    setEditingId(undefined);
    setName("");
    setVariant("Manis");
    setSizeMl("240");
    setWarehouseStock("100");
    setFactoryPrice("8000");
    setSalesMargin("1500");
    setStorePrice("9500");
    setRetailPrice("11000");
    setIsModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingId(p.id);
    setName(p.name);
    setVariant(p.variant);
    setSizeMl(String(p.sizeMl));
    setWarehouseStock(String(p.warehouseStock));
    setFactoryPrice(String(p.factoryPrice));
    setSalesMargin(String(p.salesMargin));
    setStorePrice(String(p.storePrice));
    setRetailPrice(String(p.retailPrice));
    setIsModalOpen(true);
  };

  const handleSaveProduct = async () => {
    if (!name.trim()) {
      showMsg("Validasi", "Nama produk wajib diisi.");
      return;
    }
    setSaving(true);
    try {
      await upsertProduct({
        id: editingId,
        name: name.trim(),
        variant: variant.trim() || "Manis",
        sizeMl: Number(sizeMl) || 240,
        warehouseStock: Math.max(0, Number(warehouseStock) || 0),
        factoryPrice: Math.max(0, Number(factoryPrice) || 0),
        salesMargin: Math.max(0, Number(salesMargin) || 0),
        storePrice: Math.max(0, Number(storePrice) || 0),
        retailPrice: Math.max(0, Number(retailPrice) || 0),
      });
      setIsModalOpen(false);
    } catch (err: any) {
      showMsg("Gagal Menyimpan", err?.message || "Terjadi kesalahan.");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelMovement = async (mov: StockMovement) => {
    try {
      await cancelStockMovementSameDay(mov.id, "Dibatalkan Owner (salah input)");
      showMsg("Berhasil", "Catatan stok berhasil dibatalkan dan saldo dikembalikan.");
    } catch (err: any) {
      showMsg("Gagal Membatalkan", err?.message || "Tidak dapat membatalkan catatan.");
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title={activeTab === "produk" ? "Produk dan Harga" : "Riwayat Aktivitas"}
        subtitle={
          activeTab === "produk"
            ? `Total stok gudang: ${totalWarehouseStock} botol`
            : "Catatan ambil & kembali barang sales"
        }
        actions={[
          {
            icon: activeTab === "produk" ? "plus" : "inventory",
            label: activeTab === "produk" ? "Tambah Produk" : "Lihat Produk",
            onPress: () => (activeTab === "produk" ? openNewProduct() : setActiveTab("produk")),
          },
        ]}
      />
      <SheetBody>
        <View style={s.tabBar}>
          <Pressable
            onPress={() => setActiveTab("produk")}
            style={[s.tabBtn, activeTab === "produk" && s.tabBtnActive]}
          >
            <Text style={[s.tabText, activeTab === "produk" && s.tabTextActive]}>
              Produk ({products.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab("riwayat")}
            style={[s.tabBtn, activeTab === "riwayat" && s.tabBtnActive]}
          >
            <Text style={[s.tabText, activeTab === "riwayat" && s.tabTextActive]}>
              Riwayat ({filteredMovements.length})
            </Text>
          </Pressable>
        </View>

        {activeTab === "produk" ? (
          <View style={{ flex: 1 }}>
            <View style={s.searchWrap}>
              <TextInput
                style={s.searchInput}
                placeholder="Cari nama produk atau ukuran..."
                placeholderTextColor={C.muted}
                value={search}
                onChangeText={setSearch}
              />
            </View>

            <FlatList
              data={filteredProducts}
              keyExtractor={(item) => item.id}
              contentContainerStyle={s.listContent}
              contentInsetAdjustmentBehavior="automatic"
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
              renderItem={({ item, index }) => (
                <Pressable onPress={() => openEditProduct(item)} style={s.productCard}>
                  <View style={s.rowBetween}>
                    <View style={s.productLeft}>
                      <View
                        style={[
                          s.circleIcon,
                          { backgroundColor: index % 2 === 0 ? C.primaryContainer : C.warningBg },
                        ]}
                      >
                        <AppIcon
                          name="bottle"
                          size={19}
                          color={index % 2 === 0 ? C.primary : C.onWarning}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.productName}>{item.name}</Text>
                        <Text style={s.productMeta}>
                          {item.sizeMl} ml • {item.variant}
                        </Text>
                      </View>
                    </View>
                    <View
                      style={[
                        s.stockPill,
                        { backgroundColor: index % 2 === 0 ? C.primaryContainer : C.warningBg },
                      ]}
                    >
                      <Text
                        style={[
                          s.stockPillText,
                          { color: index % 2 === 0 ? C.primary : C.onWarning },
                        ]}
                      >
                        {item.warehouseStock} btl
                      </Text>
                    </View>
                  </View>

                  <View style={s.cardDivider} />

                  <View style={s.rowBetween}>
                    <View style={s.priceInlineGroup}>
                      <View>
                        <Text style={s.priceLabel}>Harga Toko</Text>
                        <Text style={s.priceVal}>{formatRupiah(item.storePrice)}</Text>
                      </View>
                      <View>
                        <Text style={s.priceLabel}>Setoran</Text>
                        <Text style={s.priceVal}>{formatRupiah(item.factoryPrice)}</Text>
                      </View>
                    </View>
                    <Pressable onPress={() => openEditProduct(item)} style={s.stokActionPill}>
                      <Text style={s.stokActionText}>+ Stok / Ubah</Text>
                    </Pressable>
                  </View>
                </Pressable>
              )}
              ListEmptyComponent={
                <View style={s.emptyBox}>
                  <Text style={s.emptyText}>Belum ada produk. Tekan tombol + untuk menambah produk.</Text>
                </View>
              }
            />

            <Pressable
              onPress={openNewProduct}
              accessibilityLabel="Tambah Produk Baru"
              style={s.floatingPlusBtn}
            >
              <AppIcon name="plus" size={26} color={C.onPrimary} />
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={filteredMovements}
            keyExtractor={(item) => item.id}
            contentContainerStyle={s.listContent}
            contentInsetAdjustmentBehavior="automatic"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
            ListHeaderComponent={
              <View style={s.filterBox}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterScroll}>
                  <Pressable
                    onPress={() => setSelectedSalesId("ALL")}
                    style={[s.filterChip, selectedSalesId === "ALL" && s.filterChipActive]}
                  >
                    <Text style={[s.filterChipText, selectedSalesId === "ALL" && s.filterChipTextActive]}>
                      Semua Sales
                    </Text>
                  </Pressable>
                  {salesAccounts.map((acc) => (
                    <Pressable
                      key={acc.id}
                      onPress={() => setSelectedSalesId(acc.id)}
                      style={[s.filterChip, selectedSalesId === acc.id && s.filterChipActive]}
                    >
                      <Text style={[s.filterChipText, selectedSalesId === acc.id && s.filterChipTextActive]}>
                        {acc.fullName}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <TextInput
                  style={s.dateInput}
                  placeholder="Filter tanggal (YYYY-MM-DD), mis. 2026-12-25"
                  placeholderTextColor={C.muted}
                  value={dateFilter}
                  onChangeText={setDateFilter}
                />
              </View>
            }
            renderItem={({ item }) => {
              const isReturn = item.movementType === "SALES_RETURN_WAREHOUSE";
              const isCancelled = Boolean(item.cancelledAt);
              const allowCancel = canCancelStockMovement(profile, item);
              return (
                <View style={s.movCard}>
                  <View style={s.rowBetween}>
                    <View style={s.productLeft}>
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
                        <Text style={[s.productName, isCancelled && s.strike]}>
                          {isReturn ? "Kembali ke Gudang" : "Ambil Stok Gudang"}
                        </Text>
                        <Text style={s.productMeta}>
                          {salesMap.get(item.salesId ?? "") ?? "Sales"} • {productMap.get(item.productId) ?? "Produk"}
                        </Text>
                        <Text style={s.productMeta}>
                          {formatShortDate(item.createdAt)}, {formatShortTime(item.createdAt)}
                          {isCancelled ? ` • Dibatalkan` : ""}
                        </Text>
                      </View>
                    </View>
                    <View
                      style={[
                        s.stockPill,
                        isCancelled
                          ? { backgroundColor: C.outline }
                          : isReturn
                            ? { backgroundColor: C.successBg }
                            : { backgroundColor: C.primaryContainer },
                      ]}
                    >
                      <Text
                        style={[
                          s.stockPillText,
                          isCancelled
                            ? { color: C.muted }
                            : isReturn
                              ? { color: C.success }
                              : { color: C.primary },
                        ]}
                      >
                        {isCancelled ? "Batal" : isReturn ? `+${item.qty} btl` : `${item.qty} btl`}
                      </Text>
                    </View>
                  </View>
                  {allowCancel && (
                    <Pressable onPress={() => void handleCancelMovement(item)} style={s.cancelSmallBtn}>
                      <Text style={s.cancelSmallText}>Batalkan Salah Input (Hari Ini)</Text>
                    </Pressable>
                  )}
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={s.emptyBox}>
                <Text style={s.emptyText}>Belum ada riwayat ambil atau kembali barang.</Text>
              </View>
            }
          />
        )}
      </SheetBody>

      <FormSheetModal visible={isModalOpen} onClose={() => setIsModalOpen(false)}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>{editingId ? "Ubah Produk & Harga" : "Tambah Produk"}</Text>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
            <Text style={s.inputLabel}>Nama Produk</Text>
            <TextInput style={s.input} value={name} onChangeText={setName} placeholder="Contoh: Kecap Mringin" />

            <View style={s.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Varian</Text>
                <TextInput style={s.input} value={variant} onChangeText={setVariant} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Ukuran (ml)</Text>
                <TextInput style={s.input} value={sizeMl} onChangeText={setSizeMl} keyboardType="numeric" />
              </View>
            </View>

            <View style={s.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Harga ke Toko (Rp)</Text>
                <TextInput style={s.input} value={storePrice} onChangeText={setStorePrice} keyboardType="numeric" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Setoran Owner (Rp)</Text>
                <TextInput style={s.input} value={factoryPrice} onChangeText={setFactoryPrice} keyboardType="numeric" />
              </View>
            </View>

            <View style={s.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Bagian Sales (Rp)</Text>
                <TextInput style={s.input} value={salesMargin} onChangeText={setSalesMargin} keyboardType="numeric" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Harga Jual Toko (Rp)</Text>
                <TextInput style={s.input} value={retailPrice} onChangeText={setRetailPrice} keyboardType="numeric" />
              </View>
            </View>

            <Text style={s.inputLabel}>Stok Gudang (botol)</Text>
            <TextInput style={s.input} value={warehouseStock} onChangeText={setWarehouseStock} keyboardType="numeric" />
          </ScrollView>

          <View style={s.modalActions}>
            <Pressable onPress={() => setIsModalOpen(false)} style={s.btnSecondary}>
              <Text style={s.btnSecondaryText}>Batal</Text>
            </Pressable>
            <Pressable onPress={() => void handleSaveProduct()} disabled={saving} style={s.btnPrimary}>
              <Text style={s.btnPrimaryText}>{saving ? "Menyimpan..." : "Simpan Produk"}</Text>
            </Pressable>
          </View>
        </View>
      </FormSheetModal>

      <OwnerBottomNav active="stok" />
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  tabBar: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 6,
    backgroundColor: C.card,
    borderRadius: 9999,
    padding: 4,
    borderWidth: 1,
    borderColor: C.outline,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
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
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 4,
  },
  searchInput: {
    backgroundColor: C.card,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: C.outline,
    paddingHorizontal: 16,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FontFamily.bodyRegular,
    color: C.onSurface,
  },
  listContent: {
    padding: 16,
    paddingTop: 8,
    paddingBottom: 80,
    gap: 12,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  productLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  circleIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: "center",
    alignItems: "center",
  },
  productCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 12,
  },
  productName: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  productMeta: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 2,
  },
  stockPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 9999,
  },
  stockPillText: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    fontVariant: ["tabular-nums"],
  },
  cardDivider: {
    height: 1,
    backgroundColor: C.divider,
  },
  priceInlineGroup: {
    flexDirection: "row",
    gap: 20,
  },
  priceLabel: {
    fontSize: 11,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  priceVal: {
    fontSize: 14,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  stokActionPill: {
    backgroundColor: C.primaryContainer,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  stokActionText: {
    color: C.primary,
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  floatingPlusBtn: {
    position: "absolute",
    right: 18,
    bottom: 16,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: C.primary,
    justifyContent: "center",
    alignItems: "center",
    elevation: 4,
  },
  filterBox: {
    gap: 10,
    marginBottom: 4,
  },
  filterScroll: {
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.outline,
  },
  filterChipActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  filterChipText: {
    fontSize: 12,
    fontFamily: FontFamily.headingSemiBold,
    color: C.muted,
  },
  filterChipTextActive: {
    color: C.onPrimary,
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
  },
  movCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 10,
  },
  strike: {
    textDecorationLine: "line-through",
    color: C.muted,
  },
  cancelSmallBtn: {
    alignSelf: "flex-start",
    backgroundColor: C.errorBg,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
  },
  cancelSmallText: {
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
  modalCard: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "92%",
    backgroundColor: C.card,
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  inputLabel: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
    marginBottom: 3,
  },
  input: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
    fontFamily: FontFamily.bodyRegular,
    color: C.onSurface,
  },
  twoCol: {
    flexDirection: "row",
    gap: 10,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  btnSecondary: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 9999,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
    alignItems: "center",
  },
  btnSecondaryText: {
    color: C.muted,
    fontFamily: FontFamily.headingBold,
    fontSize: 14,
  },
  btnPrimary: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 9999,
    backgroundColor: C.primary,
    alignItems: "center",
  },
  btnPrimaryText: {
    color: C.onPrimary,
    fontFamily: FontFamily.headingBold,
    fontSize: 14,
  },
});
