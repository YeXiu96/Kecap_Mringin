import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { CameraCaptureModal } from "@/components/camera-capture-modal";
import { BlueHeader, FormSheetModal, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, formatRupiah, WireframeTheme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { notifyLowStockIfNeeded, notifyOwnersRemote } from "@/lib/notificationService";
import { fetchProducts, fetchSalesInventory, fetchStores } from "@/services/inventoryService";
import { type CompressedPhoto, pickCompressedPhoto } from "@/services/mediaService";
import { createDistributionNote } from "@/services/noteService";
import { NoteType, Product, SalesInventory, Store } from "@/types/domain";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string, onOk?: () => void) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") {
    window.alert(`${title}\n\n${msg}`);
    onOk?.();
  } else {
    Alert.alert(title, msg, [{ text: "OK", onPress: onOk }]);
  }
}

export default function CreateDistributionNoteScreen() {
  const { profile } = useAuth();
  const params = useLocalSearchParams<{ storeId?: string }>();

  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<SalesInventory[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string>(params.storeId ?? "");
  const [storePickerOpen, setStorePickerOpen] = useState(false);
  const [noteType, setNoteType] = useState<NoteType>("CONSIGNMENT");
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [photo, setPhoto] = useState<CompressedPhoto | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!profile) return;
    try {
      const [stList, prods, inv] = await Promise.all([
        fetchStores(),
        fetchProducts(),
        fetchSalesInventory(profile.id),
      ]);
      setStores(stList);
      setProducts(prods);
      setInventory(inv);
      if (stList.length > 0) {
        setSelectedStoreId((prev) => prev || params.storeId || stList[0].id);
      }
    } catch (err: any) {
      console.warn("Gagal memuat form distribusi:", err?.message);
    }
  }, [params.storeId, profile]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const stockMap = useMemo(() => new Map(inventory.map((i) => [i.productId, i.goodQty])), [inventory]);
  const selectedStore = useMemo(
    () => stores.find((st) => st.id === selectedStoreId) ?? null,
    [selectedStoreId, stores]
  );

  const selectedItems = useMemo(() => {
    return products
      .filter((p) => (qtyMap[p.id] ?? 0) > 0)
      .map((p) => ({ product: p, qty: qtyMap[p.id] ?? 0 }));
  }, [products, qtyMap]);

  const totals = useMemo(() => {
    return selectedItems.reduce(
      (acc, entry) => ({
        qty: acc.qty + entry.qty,
        storeBill: acc.storeBill + entry.qty * entry.product.storePrice,
        factoryAmount: acc.factoryAmount + entry.qty * entry.product.factoryPrice,
        salesAmount: acc.salesAmount + entry.qty * entry.product.salesMargin,
      }),
      { qty: 0, storeBill: 0, factoryAmount: 0, salesAmount: 0 }
    );
  }, [selectedItems]);

  const adjustItem = (productId: string, delta: number, maxStock: number) => {
    setQtyMap((prev) => {
      const next = Math.max(0, Math.min(maxStock, (prev[productId] ?? 0) + delta));
      return { ...prev, [productId]: next };
    });
  };

  const handlePhoto = async (useCamera: boolean) => {
    if (useCamera && process.env.EXPO_OS !== "web") {
      setCameraOpen(true);
      return;
    }
    try {
      const picked = await pickCompressedPhoto(useCamera);
      if (picked) setPhoto(picked);
    } catch (err: any) {
      showMsg("Foto Nota", err?.message || "Gagal mengambil foto.");
    }
  };

  const handleSubmit = async () => {
    if (!profile) return;
    if (!selectedStoreId) {
      showMsg("Validasi", "Pilih toko tujuan terlebih dahulu.");
      return;
    }
    if (selectedItems.length === 0) {
      showMsg("Validasi", "Tambahkan minimal 1 produk untuk didistribusikan.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await createDistributionNote({
        storeId: selectedStoreId,
        noteType,
        localPhoto: photo ?? undefined,
        items: selectedItems.map((it) => ({ productId: it.product.id, qty: it.qty })),
        salesId: profile.id,
      });

      const storeLabel = selectedStore?.name ?? "Toko";
      const noteLabel = noteType === "UPFRONT" ? "Nota Putih" : "Nota Merah";
      const salesName = profile.fullName || "Sales";

      // Kirim Remote Push ke HP Owner (bukan ke HP Sales sendiri)
      void notifyOwnersRemote(
        `${noteLabel} Baru (${salesName})`,
        `${totals.qty} botol ke ${storeLabel} • ${formatRupiah(totals.storeBill)}.`,
        "/owner/history"
      );

      // Cek stok bawaan sales secara real-time setelah distribusi nota
      const updatedSalesItems = selectedItems.map((entry) => {
        const before = stockMap.get(entry.product.id) ?? 0;
        return { name: entry.product.name, qty: Math.max(0, before - entry.qty) };
      });
      void notifyLowStockIfNeeded({
        role: "sales",
        items: updatedSalesItems,
      });

      showMsg(
        res.queued ? "Tersimpan di HP" : "Nota Berhasil Dibuat",
        res.queued
          ? "Nota belum terkirim dan akan dikirim otomatis saat ada sinyal. Tidak perlu input ulang."
          : `Nota ${noteType === "UPFRONT" ? "Putih (Bayar di Awal)" : "Merah (Titip Jual)"} berhasil dicatat.`,
        () => router.replace("/notes")
      );
    } catch (err: any) {
      showMsg("Gagal Membuat Nota", err?.message || "Terjadi kesalahan.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title="Distribusi ke Toko"
        subtitle="Catat pengiriman kecap ke toko"
        showBack
      />
      <SheetBody>
        <ScrollView
          contentContainerStyle={s.content}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* 1. Pilih Toko sesuai wireframes/Sales/distribusi_ke_toko */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <View style={s.headerLeft}>
                <View style={[s.circleIcon, { backgroundColor: C.primaryContainer }]}>
                  <AppIcon name="store" size={18} color={C.primary} />
                </View>
                <Text style={s.sectionTitle}>Pilih Toko</Text>
              </View>
              <Pressable onPress={() => router.push("/sales/stores")}>
                <Text style={s.linkText}>+ Kelola Toko</Text>
              </Pressable>
            </View>
            <Pressable onPress={() => setStorePickerOpen(true)} style={s.dropdownPill}>
              <Text style={[s.dropdownText, !selectedStore && { color: C.muted }]} numberOfLines={1}>
                {selectedStore
                  ? selectedStore.address
                    ? `${selectedStore.name} — ${selectedStore.address}`
                    : selectedStore.name
                  : "Pilih toko tujuan..."}
              </Text>
              <AppIcon name="chevron-down" size={22} color={C.muted} />
            </Pressable>
          </View>

          {/* 2. Cara Bayar segmented pill */}
          <View style={{ gap: 8 }}>
            <Text style={s.sectionTitle}>Cara Bayar</Text>
            <View style={s.segmentedBar}>
              <Pressable
                onPress={() => setNoteType("UPFRONT")}
                style={[s.segBtn, noteType === "UPFRONT" && s.segBtnActive]}
              >
                <Text style={[s.segText, noteType === "UPFRONT" && s.segTextActive]}>
                  Bayar di Awal
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setNoteType("CONSIGNMENT")}
                style={[s.segBtn, noteType === "CONSIGNMENT" && s.segBtnActive]}
              >
                <Text style={[s.segText, noteType === "CONSIGNMENT" && s.segTextActive]}>
                  Titip Jual
                </Text>
              </Pressable>
            </View>
          </View>

          {/* 3. Jumlah Botol per Produk */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <View style={s.headerLeft}>
                <View style={[s.circleIcon, { backgroundColor: C.warningBg }]}>
                  <AppIcon name="inventory" size={18} color={C.onWarning} />
                </View>
                <Text style={s.sectionTitle}>Jumlah Botol</Text>
              </View>
              <Pressable onPress={() => router.push("/sales/pickup")}>
                <Text style={s.linkText}>Ambil stok</Text>
              </Pressable>
            </View>
            {products.length === 0 ? (
              <Text style={s.meta}>
                Belum ada produk aktif di gudang. Minta Owner menambahkan produk di menu Stok.
              </Text>
            ) : (
              products.map((prod) => {
                const available = stockMap.get(prod.id) ?? 0;
                const qty = qtyMap[prod.id] ?? 0;
                return (
                  <View key={prod.id} style={s.itemRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.prodName}>{prod.name}</Text>
                      <Text style={s.meta}>
                        {formatRupiah(prod.storePrice)} / btl • Stok Anda: {available} btl
                      </Text>
                    </View>
                    <View style={s.stepper}>
                      <Pressable onPress={() => adjustItem(prod.id, -1, available)} style={s.stepBtn}>
                        <Text style={s.stepBtnText}>−</Text>
                      </Pressable>
                      <Text style={s.stepQty}>{qty}</Text>
                      <Pressable onPress={() => adjustItem(prod.id, 1, available)} style={s.stepBtn}>
                        <Text style={s.stepBtnText}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })
            )}
          </View>

          {/* 4. Foto Nota */}
          <View style={s.card}>
            <View style={s.headerLeft}>
              <View style={[s.circleIcon, { backgroundColor: C.primaryContainer }]}>
                <AppIcon name="camera" size={18} color={C.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.sectionTitle}>Ketuk untuk foto nota</Text>
                <Text style={s.meta}>Pastikan nama toko &amp; jumlah botol terlihat jelas</Text>
              </View>
            </View>
            <View style={s.photoBtnRow}>
              <Pressable onPress={() => void handlePhoto(true)} style={s.photoBtn}>
                <AppIcon name="camera" size={16} color={C.primary} />
                <Text style={s.photoBtnText}>Kamera</Text>
              </Pressable>
              <Pressable onPress={() => void handlePhoto(false)} style={s.photoBtn}>
                <AppIcon name="photo" size={16} color={C.primary} />
                <Text style={s.photoBtnText}>Galeri</Text>
              </Pressable>
            </View>
            {photo ? (
              <Image source={{ uri: photo.uri }} style={s.photoPreview} contentFit="cover" />
            ) : null}
          </View>

          {/* 5. Kartu Biru Total Tagihan Toko */}
          <View style={s.heroBlueCard}>
            <View style={s.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={s.heroLabel}>Total Tagihan Toko ({totals.qty} botol)</Text>
                <Text style={s.heroValue}>{formatRupiah(totals.storeBill)}</Text>
                <Text style={s.heroSub}>
                  Setoran owner {formatRupiah(totals.factoryAmount)} • Sales {formatRupiah(totals.salesAmount)}
                </Text>
              </View>
              <View style={s.heroBottleTile}>
                <AppIcon name="bottle" size={26} color={C.primary} />
              </View>
            </View>
          </View>

          <Pressable
            onPress={() => void handleSubmit()}
            disabled={submitting || selectedItems.length === 0}
            style={[s.submitBtn, (submitting || selectedItems.length === 0) && { opacity: 0.5 }]}
          >
            {submitting ? (
              <ActivityIndicator color={C.onPrimary} />
            ) : (
              <Text style={s.submitText}>
                Simpan Nota {noteType === "UPFRONT" ? "Putih" : "Merah"} ({totals.qty} botol)
              </Text>
            )}
          </Pressable>
        </ScrollView>
      </SheetBody>

      <CameraCaptureModal
        visible={cameraOpen}
        title="Foto Bukti Nota"
        onClose={() => setCameraOpen(false)}
        onCaptured={(captured) => setPhoto(captured)}
      />

      <FormSheetModal visible={storePickerOpen} onClose={() => setStorePickerOpen(false)}>
        <View style={s.pickerSheet}>
          <View style={s.rowBetween}>
            <Text style={s.pickerTitle}>Pilih Toko Tujuan</Text>
            <Pressable
              onPress={() => {
                setStorePickerOpen(false);
                router.push("/sales/stores");
              }}
            >
              <Text style={s.linkText}>+ Kelola Toko</Text>
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }}>
            {stores.length === 0 ? (
              <Text style={s.meta}>Belum ada toko terdaftar. Tambah toko terlebih dahulu.</Text>
            ) : (
              stores.map((st) => {
                const active = st.id === selectedStoreId;
                return (
                  <Pressable
                    key={st.id}
                    onPress={() => {
                      setSelectedStoreId(st.id);
                      setStorePickerOpen(false);
                    }}
                    style={[s.pickerOption, active && s.pickerOptionActive]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[s.pickerOptionName, active && { color: C.primary }]}>{st.name}</Text>
                      {st.address ? <Text style={s.meta}>{st.address}</Text> : null}
                    </View>
                    {active ? <AppIcon name="check" size={20} color={C.primary} /> : null}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
          <Pressable onPress={() => setStorePickerOpen(false)} style={s.pickerCloseBtn}>
            <Text style={s.pickerCloseText}>Tutup</Text>
          </Pressable>
        </View>
      </FormSheetModal>
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  content: {
    padding: 16,
    paddingBottom: 36,
    gap: 14,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 10,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  circleIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: "center",
    alignItems: "center",
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  linkText: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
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
  segmentedBar: {
    flexDirection: "row",
    backgroundColor: C.card,
    borderRadius: 9999,
    padding: 4,
    borderWidth: 1,
    borderColor: C.outline,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 9999,
    alignItems: "center",
  },
  segBtnActive: {
    backgroundColor: C.primary,
  },
  segText: {
    fontSize: 13,
    fontFamily: FontFamily.headingSemiBold,
    color: C.muted,
  },
  segTextActive: {
    color: C.onPrimary,
    fontFamily: FontFamily.headingBold,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.divider,
    gap: 10,
  },
  prodName: {
    fontSize: 14,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  meta: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.surface,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: C.outline,
    padding: 3,
    gap: 8,
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.card,
    justifyContent: "center",
    alignItems: "center",
  },
  stepBtnText: {
    fontSize: 17,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
  },
  stepQty: {
    minWidth: 22,
    textAlign: "center",
    fontSize: 14,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  photoBtnRow: {
    flexDirection: "row",
    gap: 10,
  },
  photoBtn: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
    backgroundColor: C.primaryContainer,
    paddingVertical: 11,
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
  },
  photoBtnText: {
    color: C.primary,
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
  },
  photoPreview: {
    width: "100%",
    height: 170,
    borderRadius: 14,
  },
  heroBlueCard: {
    backgroundColor: C.primary,
    borderRadius: 20,
    padding: 18,
  },
  heroLabel: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 12,
    fontFamily: FontFamily.bodyMedium,
  },
  heroValue: {
    color: C.onPrimary,
    fontSize: 26,
    fontFamily: FontFamily.headingExtraBold,
    fontVariant: ["tabular-nums"],
    marginTop: 2,
  },
  heroSub: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    marginTop: 2,
  },
  heroBottleTile: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: C.primaryContainer,
    justifyContent: "center",
    alignItems: "center",
  },
  submitBtn: {
    backgroundColor: C.primary,
    borderRadius: 9999,
    paddingVertical: 15,
    alignItems: "center",
  },
  submitText: {
    color: C.onPrimary,
    fontSize: 15,
    fontFamily: FontFamily.headingBold,
  },
});
