import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { BlueHeader, FormSheetModal, OwnerBottomNav, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, formatRupiah, WireframeTheme } from "@/constants/theme";
import {
  fetchImportedKecapProducts,
  type ImportedKecapProduct,
} from "@/services/importedProductService";
import {
  addWarehouseStock,
  fetchProducts,
  getCachedProducts,
  subscribeProducts,
  upsertProduct,
} from "@/services/inventoryService";
import { Product } from "@/types/domain";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

export default function OwnerProductsScreen() {
  const [products, setProducts] = useState<Product[]>(() => getCachedProducts());
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [refreshing, setRefreshing] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [addStockQty, setAddStockQty] = useState("50");
  const [addingStock, setAddingStock] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [variant, setVariant] = useState("Manis");
  const [sizeMl, setSizeMl] = useState("240");
  const [warehouseStock, setWarehouseStock] = useState("100");
  const [factoryPrice, setFactoryPrice] = useState("8000");
  const [salesMargin, setSalesMargin] = useState("1500");
  /** Stok gudang saat form dibuka; yang dikirim hanya selisihnya. */
  const [openedStock, setOpenedStock] = useState(0);
  const [retailPrice, setRetailPrice] = useState("11000");
  const [saving, setSaving] = useState(false);

  // Modul 3: Katalog referensi produk kecap (hanya kecap) dari External API Open Food Facts v2
  const [importedKecapList, setImportedKecapList] = useState<ImportedKecapProduct[]>([]);
  const [loadingImports, setLoadingImports] = useState(true);
  const [importError, setImportError] = useState<string | null>(null);

  const loadImportedKecap = useCallback(async () => {
    setLoadingImports(true);
    setImportError(null);
    try {
      const items = await fetchImportedKecapProducts(false);
      setImportedKecapList(items);
    } catch (err: any) {
      setImportError(err?.message || "Gagal mengambil data katalog kecap.");
    } finally {
      setLoadingImports(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchImportedKecapProducts()
      .then((items) => {
        if (!active) return;
        setImportedKecapList(items);
        setImportError(null);
      })
      .catch((err: any) => {
        if (!active) return;
        setImportError(err?.message || "Gagal mengambil data katalog kecap.");
      })
      .finally(() => {
        if (active) setLoadingImports(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadData = useCallback(async (force = false) => {
    try {
      const prods = await fetchProducts({ force });
      setProducts(prods);
    } catch (err: any) {
      console.warn("Gagal memuat produk:", err?.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      return subscribeProducts((p) => setProducts([...p]));
    }, [loadData])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadData(true);
    } finally {
      setRefreshing(false);
    }
  }, [loadData]);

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

  const openNewProduct = () => {
    setEditingId(undefined);
    setName("");
    setVariant("Manis");
    setSizeMl("240");
    setWarehouseStock("100");
    setFactoryPrice("8000");
    setSalesMargin("1500");
    setOpenedStock(0);
    setRetailPrice("11000");
    setIsModalOpen(true);
  };

  const openNewProductFromImport = (item: ImportedKecapProduct) => {
    setEditingId(undefined);
    setName(item.title.toLowerCase().includes(item.brand.toLowerCase()) ? item.title : `${item.title} ${item.brand}`);
    setVariant("Manis");
    setSizeMl(String(item.sizeMl));
    setWarehouseStock("20");
    setFactoryPrice("10000");
    setSalesMargin("2000");
    setOpenedStock(0);
    setRetailPrice("14000");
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
    setOpenedStock(p.warehouseStock);
    setRetailPrice(String(p.retailPrice));
    setIsModalOpen(true);
  };

  const openAddStockModal = (p: Product) => {
    setStockModalProduct(p);
    setAddStockQty("50");
  };

  const handleAddStock = async () => {
    if (!stockModalProduct) return;
    const qty = Math.max(0, Number(addStockQty) || 0);
    if (qty <= 0) {
      showMsg("Validasi", "Jumlah tambahan stok harus lebih dari 0.");
      return;
    }
    setAddingStock(true);
    try {
      await addWarehouseStock(stockModalProduct.id, qty);
      setStockModalProduct(null);
      showMsg("Berhasil", `Stok ${stockModalProduct.name} ditambah +${qty} botol.`);
    } catch (err: any) {
      showMsg("Gagal Tambah Stok", err?.message || "Terjadi kesalahan.");
    } finally {
      setAddingStock(false);
    }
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
        stockChange: Math.max(0, Number(warehouseStock) || 0) - openedStock,
        factoryPrice: Math.max(0, Number(factoryPrice) || 0),
        salesMargin: Math.max(0, Number(salesMargin) || 0),
        retailPrice: Math.max(0, Number(retailPrice) || 0),
      });
      setIsModalOpen(false);
    } catch (err: any) {
      showMsg("Gagal Menyimpan", err?.message || "Terjadi kesalahan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title="Produk dan Harga"
        subtitle={`Total stok gudang: ${totalWarehouseStock.toLocaleString("id-ID")} botol`}
        actions={[
          {
            icon: "inventory",
            label: "Riwayat Aktivitas",
            onPress: () => router.push("/owner/history"),
          },
        ]}
      />
      <SheetBody>
        <View style={{ flex: 1 }}>
          <View style={s.searchWrap}>
            <TextInput
              style={s.searchInput}
              placeholder="Cari nama produk atau ukuran..."
              placeholderTextColor={C.muted}
              value={search}
              onChangeText={setSearch}
            />
            <Pressable
              onPress={() => router.push("/owner/handover-stock" as any)}
              style={({ pressed }) => [s.handoverBtn, pressed && { opacity: 0.85 }]}
            >
              <AppIcon name="truck" size={18} color={C.onPrimary} />
              <Text style={s.handoverBtnText}>Serahkan Stok ke Sales</Text>
            </Pressable>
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
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        openAddStockModal(item);
                      }}
                      style={s.stokActionPill}
                    >
                      <Text style={s.stokActionText}>+ Stok</Text>
                    </Pressable>
                  </View>
                </Pressable>
              )}
              ListEmptyComponent={
                <View style={s.emptyBox}>
                  <Text style={s.emptyText}>Belum ada produk. Tekan tombol + untuk menambah produk.</Text>
                </View>
              }
              ListFooterComponent={
                <View style={s.importSection}>
                  <View style={s.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.importSectionTitle}>Referensi Produk Kecap</Text>
                      <Text style={s.productMeta}>
                        Katalog kecap asli dari Open Food Facts • Ketuk untuk tambah ke katalog
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void loadImportedKecap()}
                      disabled={loadingImports}
                      style={s.stokActionPill}
                    >
                      <Text style={s.stokActionText}>{loadingImports ? "..." : "Muat Ulang"}</Text>
                    </Pressable>
                  </View>

                  {loadingImports && importedKecapList.length === 0 ? (
                    <View style={s.emptyBox}>
                      <ActivityIndicator color={C.primary} />
                      <Text style={[s.emptyText, { marginTop: 8 }]}>Memuat katalog kecap...</Text>
                    </View>
                  ) : importError ? (
                    <View style={s.emptyBox}>
                      <Text style={s.emptyText}>{importError}</Text>
                    </View>
                  ) : importedKecapList.length === 0 ? (
                    <View style={s.emptyBox}>
                      <Text style={s.emptyText}>Belum ada data kecap tersedia.</Text>
                    </View>
                  ) : (
                    importedKecapList.map((kecap) => (
                      <Pressable
                        key={kecap.code}
                        onPress={() => openNewProductFromImport(kecap)}
                        style={s.importCard}
                      >
                        <Image
                          source={{ uri: kecap.thumbnail }}
                          style={s.importThumb}
                          contentFit="cover"
                        />
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={s.productName} numberOfLines={1}>
                            {kecap.title}
                          </Text>
                          <Text style={s.productMeta} numberOfLines={1}>
                            Merek: {kecap.brand} • {kecap.quantityLabel}
                          </Text>
                          <Text style={s.importPrice}>Barcode: {kecap.code}</Text>
                        </View>
                        <View style={s.stokActionPill}>
                          <Text style={s.stokActionText}>+ Tambah</Text>
                        </View>
                      </Pressable>
                    ))
                  )}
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
      </SheetBody>

      <FormSheetModal visible={isModalOpen} onClose={() => setIsModalOpen(false)}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>{editingId ? "Ubah Produk & Harga" : "Tambah Produk"}</Text>
          <View style={{ gap: 10 }}>
            <Text style={s.inputLabel}>Nama Produk</Text>
            <BottomSheetTextInput style={s.input} value={name} onChangeText={setName} placeholder="Contoh: Kecap Mringin" />

            <View style={s.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Varian</Text>
                <BottomSheetTextInput style={s.input} value={variant} onChangeText={setVariant} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Ukuran (ml)</Text>
                <BottomSheetTextInput style={s.input} value={sizeMl} onChangeText={setSizeMl} keyboardType="numeric" />
              </View>
            </View>

            <View style={s.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Setoran Owner (Rp)</Text>
                <BottomSheetTextInput style={s.input} value={factoryPrice} onChangeText={setFactoryPrice} keyboardType="numeric" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Bagian Sales (Rp)</Text>
                <BottomSheetTextInput style={s.input} value={salesMargin} onChangeText={setSalesMargin} keyboardType="numeric" />
              </View>
            </View>
            <Text style={s.productMeta}>
              Harga ke toko: {formatRupiah((Number(factoryPrice) || 0) + (Number(salesMargin) || 0))} per botol
            </Text>

            <Text style={s.inputLabel}>Harga Jual Toko ke Pembeli (Rp)</Text>
            <BottomSheetTextInput style={s.input} value={retailPrice} onChangeText={setRetailPrice} keyboardType="numeric" />

            <Text style={s.inputLabel}>Stok Gudang (botol)</Text>
            <BottomSheetTextInput style={s.input} value={warehouseStock} onChangeText={setWarehouseStock} keyboardType="numeric" />
          </View>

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

      <FormSheetModal visible={Boolean(stockModalProduct)} onClose={() => setStockModalProduct(null)}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>Tambah Stok Gudang</Text>
          {stockModalProduct && (
            <>
              <Text style={s.productMeta}>
                {stockModalProduct.name} ({stockModalProduct.sizeMl} ml) • Stok saat ini:{" "}
                {stockModalProduct.warehouseStock} btl
              </Text>
              <Text style={s.inputLabel}>Jumlah Tambahan Stok (botol)</Text>
              <BottomSheetTextInput
                style={s.input}
                value={addStockQty}
                onChangeText={setAddStockQty}
                keyboardType="numeric"
                placeholder="Contoh: 50"
              />
              <Text style={s.productMeta}>
                Total setelah ditambah:{" "}
                {stockModalProduct.warehouseStock + Math.max(0, Number(addStockQty) || 0)} botol
              </Text>
              <View style={s.modalActions}>
                <Pressable onPress={() => setStockModalProduct(null)} style={s.btnSecondary}>
                  <Text style={s.btnSecondaryText}>Batal</Text>
                </Pressable>
                <Pressable onPress={() => void handleAddStock()} disabled={addingStock} style={s.btnPrimary}>
                  <Text style={s.btnPrimaryText}>{addingStock ? "Menyimpan..." : "+ Tambah Stok"}</Text>
                </Pressable>
              </View>
            </>
          )}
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
    gap: 10,
  },
  handoverBtn: {
    backgroundColor: C.primary,
    borderRadius: 9999,
    paddingVertical: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  handoverBtnText: {
    color: C.onPrimary,
    fontSize: 13,
    fontFamily: FontFamily.headingExtraBold,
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
  importSection: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: C.divider,
    gap: 10,
  },
  importSectionTitle: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  importCard: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  importThumb: {
    width: 54,
    height: 54,
    borderRadius: 12,
    backgroundColor: C.surface,
  },
  importPrice: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
    marginTop: 2,
  },
});
