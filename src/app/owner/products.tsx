import React, { useCallback, useState } from "react";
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
import { router, useFocusEffect } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { useAuth } from "@/context/AuthContext";
import { canAccessOwnerFeature } from "@/services/domainRules";
import {
  fetchActiveSalesAccounts,
  fetchProducts,
  setAccountActiveStatus,
  subscribeProducts,
  transferWarehouseToSales,
  upsertProduct,
} from "@/services/inventoryService";
import { Product, Profile } from "@/types/domain";

export default function OwnerProductsScreen() {
  const { profile } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [salesList, setSalesList] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSalesId, setSelectedSalesId] = useState<string>("");
  const [transferQty, setTransferQty] = useState<string>("10");

  // Form produk baru
  const [name, setName] = useState("");
  const [variant, setVariant] = useState("Manis");
  const [sizeMl, setSizeMl] = useState("240");
  const [warehouseStock, setWarehouseStock] = useState("50");
  const [factoryPrice, setFactoryPrice] = useState("8000");
  const [salesMargin, setSalesMargin] = useState("1500");
  const [retailPrice, setRetailPrice] = useState("11000");
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [prods, sales] = await Promise.all([fetchProducts(), fetchActiveSalesAccounts()]);
      setProducts(prods);
      setSalesList(sales);
      const firstActive = sales.find((s) => s.isActive);
      if (firstActive && !selectedSalesId) setSelectedSalesId(firstActive.id);
    } catch (err: any) {
      Alert.alert("Gagal Memuat", err.message || "Gagal memuat data owner.");
    } finally {
      setLoading(false);
    }
  }, [selectedSalesId]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
      return subscribeProducts((updated) => setProducts([...updated]));
    }, [loadAll])
  );

  if (!canAccessOwnerFeature(profile)) {
    return (
      <View style={s.center}>
        <Text style={s.title}>Akses Khusus Owner</Text>
        <Pressable onPress={() => router.replace("/")} style={s.btnPrimary}>
          <Text style={s.btnPrimaryText}>Kembali</Text>
        </Pressable>
      </View>
    );
  }

  const handleSaveProduct = async () => {
    const fPrice = Number(factoryPrice) || 0;
    const margin = Number(salesMargin) || 0;
    if (!name.trim()) {
      Alert.alert("Validasi", "Nama produk wajib diisi.");
      return;
    }
    setSubmitting(true);
    try {
      await upsertProduct({
        name,
        variant,
        sizeMl: Number(sizeMl) || 240,
        warehouseStock: Number(warehouseStock) || 0,
        factoryPrice: fPrice,
        salesMargin: margin,
        storePrice: fPrice + margin,
        retailPrice: Number(retailPrice) || fPrice + margin,
      });
      setName("");
      Alert.alert("Berhasil", "Produk berhasil ditambahkan ke gudang.");
    } catch (err: any) {
      Alert.alert("Gagal", err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransfer = async (productId: string) => {
    if (!selectedSalesId) {
      Alert.alert("Pilih Sales", "Pilih akun sales aktif terlebih dahulu.");
      return;
    }
    const qty = Number(transferQty);
    if (!qty || qty <= 0) {
      Alert.alert("Validasi", "Jumlah serah terima minimal 1 botol.");
      return;
    }
    try {
      await transferWarehouseToSales(selectedSalesId, productId, qty);
      Alert.alert("Berhasil", `${qty} botol diserahkan ke sales.`);
    } catch (err: any) {
      Alert.alert("Gagal Serah Stok", err.message);
    }
  };

  const handleToggleSales = async (sales: Profile) => {
    try {
      await setAccountActiveStatus(sales.id, !sales.isActive);
      await loadAll();
    } catch (err: any) {
      Alert.alert("Gagal", err.message);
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
        <Text style={s.headerTitle}>Kelola Produk & Stok Gudang</Text>
        <View style={{ width: 60 }} />
      </View>

      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.listContent}
        ListHeaderComponent={
          <View style={s.section}>
            <Text style={s.sectionTitle}>Aktivasi & Pilih Sales</Text>
            {salesList.map((sales) => (
              <View key={sales.id} style={s.salesRow}>
                <Pressable
                  style={[s.salesSelect, selectedSalesId === sales.id && s.salesSelected]}
                  onPress={() => sales.isActive && setSelectedSalesId(sales.id)}
                >
                  <Text style={s.salesName}>
                    {sales.fullName} {sales.isActive ? "(Aktif)" : "(Nonaktif)"}
                  </Text>
                </Pressable>
                <Pressable
                  style={[s.toggleBtn, sales.isActive ? s.btnWarn : s.btnSuccess]}
                  onPress={() => handleToggleSales(sales)}
                >
                  <Text style={s.toggleText}>{sales.isActive ? "Nonaktifkan" : "Aktifkan"}</Text>
                </Pressable>
              </View>
            ))}

            <Text style={[s.sectionTitle, { marginTop: 14 }]}>Jumlah Serah Terima ke Sales</Text>
            <TextInput
              style={s.input}
              keyboardType="number-pad"
              value={transferQty}
              onChangeText={setTransferQty}
              placeholder="Jumlah botol"
            />

            <Text style={[s.sectionTitle, { marginTop: 16 }]}>Tambah Produk Baru</Text>
            <TextInput style={s.input} value={name} onChangeText={setName} placeholder="Nama produk (mis. Kecap 240ml)" />
            <View style={s.rowInputs}>
              <TextInput style={[s.input, s.half]} value={variant} onChangeText={setVariant} placeholder="Varian" />
              <TextInput style={[s.input, s.half]} keyboardType="number-pad" value={sizeMl} onChangeText={setSizeMl} placeholder="Ukuran (ml)" />
            </View>
            <TextInput style={s.input} keyboardType="number-pad" value={warehouseStock} onChangeText={setWarehouseStock} placeholder="Stok Gudang" />
            <View style={s.rowInputs}>
              <TextInput style={[s.input, s.half]} keyboardType="number-pad" value={factoryPrice} onChangeText={setFactoryPrice} placeholder="Harga Pabrik" />
              <TextInput style={[s.input, s.half]} keyboardType="number-pad" value={salesMargin} onChangeText={setSalesMargin} placeholder="Bagian Sales" />
            </View>
            <TextInput style={s.input} keyboardType="number-pad" value={retailPrice} onChangeText={setRetailPrice} placeholder="Info Harga Jual Toko" />
            <Pressable style={s.btnPrimary} onPress={handleSaveProduct} disabled={submitting}>
              <Text style={s.btnPrimaryText}>{submitting ? "Menyimpan..." : "+ Simpan Produk"}</Text>
            </Pressable>

            <Text style={[s.sectionTitle, { marginTop: 18 }]}>Daftar Produk Gudang</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={s.card}>
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>{item.name} ({item.sizeMl} ml)</Text>
              <Text style={s.cardSub}>
                Gudang: {item.warehouseStock} btl • Pabrik: Rp{item.factoryPrice.toLocaleString("id-ID")} • Sales: Rp{item.salesMargin.toLocaleString("id-ID")} • Toko: Rp{item.storePrice.toLocaleString("id-ID")}
              </Text>
            </View>
            <Pressable style={s.transferBtn} onPress={() => handleTransfer(item.id)}>
              <Text style={s.transferBtnText}>Serahkan</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8F6F1" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, gap: 12 },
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
  section: { marginBottom: 12, gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: "800", color: "#3D1700" },
  title: { fontSize: 18, fontWeight: "800", color: "#3D1700" },
  salesRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  salesSelect: { flex: 1, backgroundColor: "#FFF", padding: 10, borderRadius: 8, borderWidth: 1, borderColor: "#DDD" },
  salesSelected: { borderColor: "#3D1700", backgroundColor: "#FFF5EB" },
  salesName: { fontWeight: "700", color: "#3D1700" },
  toggleBtn: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8 },
  btnSuccess: { backgroundColor: "#1E7D44" },
  btnWarn: { backgroundColor: "#9E3B2B" },
  toggleText: { color: "#FFF", fontWeight: "700", fontSize: 12 },
  input: { backgroundColor: "#FFF", borderWidth: 1, borderColor: "#DDD", borderRadius: 8, padding: 10 },
  rowInputs: { flexDirection: "row", gap: 8 },
  half: { flex: 1 },
  btnPrimary: { backgroundColor: "#3D1700", padding: 12, borderRadius: 10, alignItems: "center" },
  btnPrimaryText: { color: "#FFF", fontWeight: "800" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFF",
    padding: 12,
    borderRadius: 10,
    marginBottom: 10,
    gap: 10,
  },
  cardTitle: { fontWeight: "800", color: "#3D1700", fontSize: 14 },
  cardSub: { fontSize: 12, color: "#5C4B40", marginTop: 4 },
  transferBtn: { backgroundColor: "#C87D20", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  transferBtnText: { color: "#FFF", fontWeight: "800", fontSize: 12 },
});
