import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { useAuth } from "@/context/AuthContext";
import { calculateNoteTotals } from "@/services/calculationService";
import {
  createStore,
  fetchProducts,
  fetchSalesInventory,
  fetchStores,
} from "@/services/inventoryService";
import { pickCompressedPhoto } from "@/services/mediaService";
import { createDistributionNote } from "@/services/noteService";
import { NoteType, Product, SalesInventory, Store } from "@/types/domain";

export default function CreateNoteScreen() {
  const { user } = useAuth();
  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<SalesInventory[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedStoreId, setSelectedStoreId] = useState("");
  const [newStoreName, setNewStoreName] = useState("");
  const [noteType, setNoteType] = useState<NoteType>("CONSIGNMENT");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const userId = user?.id;
  const loadData = useCallback(async () => {
    if (!userId) return;
    try {
      const [st, pr, inv] = await Promise.all([
        fetchStores(),
        fetchProducts(),
        fetchSalesInventory(userId),
      ]);
      setStores(st);
      setProducts(pr);
      setInventory(inv);
      if (st.length > 0 && !selectedStoreId) setSelectedStoreId(st[0].id);
    } catch (err: any) {
      Alert.alert("Gagal Memuat", err.message);
    } finally {
      setLoading(false);
    }
  }, [userId, selectedStoreId]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const inventoryMap = useMemo(
    () => new Map(inventory.map((i) => [i.productId, i.goodQty])),
    [inventory]
  );

  const previewTotals = useMemo(() => {
    const items = products
      .map((p) => ({
        qtyInitial: quantities[p.id] ?? 0,
        factoryPriceSnapshot: p.factoryPrice,
        salesMarginSnapshot: p.salesMargin,
        storePriceSnapshot: p.storePrice,
      }))
      .filter((i) => i.qtyInitial > 0);
    return calculateNoteTotals(items);
  }, [products, quantities]);

  const handleAddStore = async () => {
    if (!user?.id || !newStoreName.trim()) return;
    try {
      const created = await createStore({
        name: newStoreName,
        address: "",
        phone: "",
        createdBy: user.id,
      });
      setStores((prev) => [...prev, created]);
      setSelectedStoreId(created.id);
      setNewStoreName("");
    } catch (err: any) {
      Alert.alert("Gagal Tambah Toko", err.message);
    }
  };

  const handlePickPhoto = async (useCamera: boolean) => {
    try {
      const uri = await pickCompressedPhoto(useCamera);
      if (uri) setPhotoUri(uri);
    } catch (err: any) {
      Alert.alert("Foto Nota", err.message);
    }
  };

  const handleSubmit = async () => {
    if (!selectedStoreId) {
      Alert.alert("Validasi", "Pilih toko tujuan terlebih dahulu.");
      return;
    }
    const items = Object.entries(quantities)
      .filter(([, qty]) => qty > 0)
      .map(([productId, qty]) => ({ productId, qty }));

    if (items.length === 0) {
      Alert.alert("Validasi", "Isi jumlah botol minimal 1 produk.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await createDistributionNote({
        storeId: selectedStoreId,
        noteType,
        localPhotoUri: photoUri ?? undefined,
        items,
        salesId: user?.id,
      });
      Alert.alert(
        "Berhasil",
        result.queued
          ? "Sedang offline: nota dan foto disimpan di HP dan akan dikirim otomatis saat koneksi kembali."
          : "Nota distribusi berhasil dicatat.",
        [{ text: "OK", onPress: () => router.back() }]
      );
    } catch (err: any) {
      Alert.alert("Gagal Simpan Nota", err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color={AppTheme.colors.primary} />
      </View>
    );
  }

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={s.backText}>← Kembali</Text>
        </Pressable>
        <Text style={s.headerTitle}>Buat Nota Distribusi</Text>
        <View style={{ width: 60 }} />
      </View>

      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.listContent}
        ListHeaderComponent={
          <View style={s.section}>
            <Text style={s.sectionTitle}>1. Pilih Toko</Text>
            <View style={s.pillWrap}>
              {stores.map((st) => (
                <Pressable
                  key={st.id}
                  style={[s.pill, selectedStoreId === st.id && s.pillActive]}
                  onPress={() => setSelectedStoreId(st.id)}
                >
                  <Text style={[s.pillText, selectedStoreId === st.id && s.pillTextActive]}>
                    {st.name}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={s.row}>
              <TextInput
                style={[s.input, { flex: 1 }]}
                value={newStoreName}
                onChangeText={setNewStoreName}
                placeholder="Nama toko baru..."
              />
              <Pressable style={s.addBtn} onPress={handleAddStore}>
                <Text style={s.addBtnText}>+ Toko</Text>
              </Pressable>
            </View>

            <Text style={[s.sectionTitle, { marginTop: 10 }]}>2. Jenis Nota</Text>
            <View style={s.row}>
              <Pressable
                style={[s.typeBtn, noteType === "UPFRONT" && s.typeActiveWhite]}
                onPress={() => setNoteType("UPFRONT")}
              >
                <Text style={s.typeTitle}>Bayar di Awal (Putih)</Text>
              </Pressable>
              <Pressable
                style={[s.typeBtn, noteType === "CONSIGNMENT" && s.typeActiveRed]}
                onPress={() => setNoteType("CONSIGNMENT")}
              >
                <Text style={s.typeTitle}>Titip Jual (Merah)</Text>
              </Pressable>
            </View>

            <Text style={[s.sectionTitle, { marginTop: 10 }]}>3. Foto Nota Kertas</Text>
            <View style={s.row}>
              <Pressable style={s.photoBtn} onPress={() => handlePickPhoto(true)}>
                <Text style={s.photoBtnText}>📷 Kamera</Text>
              </Pressable>
              <Pressable style={s.photoBtn} onPress={() => handlePickPhoto(false)}>
                <Text style={s.photoBtnText}>🖼️ Galeri</Text>
              </Pressable>
            </View>
            {photoUri && (
              <Image source={{ uri: photoUri }} style={s.previewImg} contentFit="cover" />
            )}

            <Text style={[s.sectionTitle, { marginTop: 10 }]}>4. Produk dari Stok Bawaan</Text>
          </View>
        }
        renderItem={({ item }) => {
          const available = inventoryMap.get(item.id) ?? 0;
          const qty = quantities[item.id] ?? 0;
          return (
            <View style={s.card}>
              <View style={{ flex: 1 }}>
                <Text style={s.cardTitle}>{item.name}</Text>
                <Text style={s.cardSub}>
                  Stok bawaan: {available} btl • Harga toko: Rp{item.storePrice.toLocaleString("id-ID")}
                </Text>
              </View>
              <View style={s.qtyControls}>
                <Pressable
                  style={s.qtyBtn}
                  onPress={() => setQuantities((p) => ({ ...p, [item.id]: Math.max(0, qty - 1) }))}
                >
                  <Text style={s.qtyBtnText}>-</Text>
                </Pressable>
                <Text style={s.qtyValue}>{qty}</Text>
                <Pressable
                  style={s.qtyBtn}
                  onPress={() => setQuantities((p) => ({ ...p, [item.id]: Math.min(available, qty + 1) }))}
                >
                  <Text style={s.qtyBtnText}>+</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
        ListFooterComponent={
          <View style={s.summaryBox}>
            <Text style={s.summaryLine}>Total Botol: {previewTotals.totalQty} btl</Text>
            <Text style={s.summaryLine}>Tagihan Toko: Rp{previewTotals.totalStoreBill.toLocaleString("id-ID")}</Text>
            <Text style={s.summaryLine}>Setoran Owner: Rp{previewTotals.totalFactoryAmount.toLocaleString("id-ID")}</Text>
            <Text style={s.summaryLine}>Bagian Sales: Rp{previewTotals.totalSalesAmount.toLocaleString("id-ID")}</Text>
            <Pressable style={s.submitBtn} onPress={handleSubmit} disabled={submitting}>
              <Text style={s.submitText}>{submitting ? "Menyimpan..." : "Simpan Nota Distribusi"}</Text>
            </Pressable>
          </View>
        }
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8F6F1" },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    backgroundColor: "#3D1700",
  },
  backText: { color: "#FFFFFF", fontWeight: "700" },
  headerTitle: { color: "#FFFFFF", fontWeight: "800", fontSize: 16 },
  listContent: { padding: 16, paddingBottom: 40 },
  section: { gap: 8, marginBottom: 12 },
  sectionTitle: { fontSize: 14, fontWeight: "800", color: "#3D1700" },
  pillWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: "#FFF", borderWidth: 1, borderColor: "#DDD" },
  pillActive: { backgroundColor: "#3D1700", borderColor: "#3D1700" },
  pillText: { color: "#3D1700", fontWeight: "700", fontSize: 12 },
  pillTextActive: { color: "#FFF" },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: { backgroundColor: "#FFF", borderWidth: 1, borderColor: "#DDD", borderRadius: 8, padding: 10 },
  addBtn: { backgroundColor: "#C87D20", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  addBtnText: { color: "#FFF", fontWeight: "800" },
  typeBtn: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: "#FFF", borderWidth: 1, borderColor: "#DDD", alignItems: "center" },
  typeActiveWhite: { borderColor: "#1E7D44", backgroundColor: "#EAF7EF" },
  typeActiveRed: { borderColor: "#B42318", backgroundColor: "#FDECEC" },
  typeTitle: { fontWeight: "800", color: "#3D1700", fontSize: 12 },
  photoBtn: { flex: 1, padding: 10, borderRadius: 8, backgroundColor: "#EFEAE2", alignItems: "center" },
  photoBtnText: { fontWeight: "700", color: "#3D1700" },
  previewImg: { width: "100%", height: 140, borderRadius: 10, marginTop: 6 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFF",
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
  },
  cardTitle: { fontWeight: "800", color: "#3D1700" },
  cardSub: { fontSize: 12, color: "#5C4B40", marginTop: 2 },
  qtyControls: { flexDirection: "row", alignItems: "center", gap: 8 },
  qtyBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: "#EFEAE2", alignItems: "center", justifyContent: "center" },
  qtyBtnText: { fontWeight: "800", fontSize: 16, color: "#3D1700" },
  qtyValue: { fontWeight: "800", minWidth: 24, textAlign: "center" },
  summaryBox: { backgroundColor: "#FFF", padding: 14, borderRadius: 12, marginTop: 10, gap: 6 },
  summaryLine: { fontWeight: "700", color: "#3D1700" },
  submitBtn: { marginTop: 8, backgroundColor: "#3D1700", padding: 14, borderRadius: 10, alignItems: "center" },
  submitText: { color: "#FFF", fontWeight: "800" },
});
