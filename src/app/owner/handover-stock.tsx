import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import {
  BlueHeader,
  FormSheetModal,
  ScreenFrame,
  SheetBody,
} from "@/components/wireframe-shell";
import { FontFamily, WireframeTheme } from "@/constants/theme";
import { notifyLowStockIfNeeded, notifyUserRemote } from "@/lib/notificationService";
import {
  fetchActiveSalesAccounts,
  fetchProducts,
  subscribeProducts,
  transferWarehouseToSales,
} from "@/services/inventoryService";
import { Product, Profile } from "@/types/domain";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

export default function OwnerHandoverStockScreen() {
  const [salesAccounts, setSalesAccounts] = useState<Profile[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedSalesId, setSelectedSalesId] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [qty, setQty] = useState(50);
  const [salesPickerOpen, setSalesPickerOpen] = useState(false);
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [accounts, prods] = await Promise.all([
        fetchActiveSalesAccounts(),
        fetchProducts(),
      ]);
      const activeSales = accounts.filter((a) => a.isActive);
      setSalesAccounts(activeSales);
      setProducts(prods);
      if (activeSales.length > 0) {
        setSelectedSalesId((prev) =>
          prev && activeSales.some((a) => a.id === prev) ? prev : activeSales[0].id
        );
      }
      if (prods.length > 0) {
        setSelectedProductId((prev) =>
          prev && prods.some((p) => p.id === prev) ? prev : prods[0].id
        );
      }
    } catch (err: any) {
      console.warn("Gagal memuat data serah stok:", err?.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      return subscribeProducts((p) => setProducts([...p]));
    }, [loadData])
  );

  const selectedSales = useMemo(
    () => salesAccounts.find((a) => a.id === selectedSalesId),
    [salesAccounts, selectedSalesId]
  );
  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId),
    [products, selectedProductId]
  );

  const remainingWarehouse = Math.max(
    0,
    (selectedProduct?.warehouseStock ?? 0) - Math.max(0, qty)
  );

  const handleSubmit = async () => {
    if (!selectedSalesId) {
      showMsg("Validasi", "Pilih sales aktif terlebih dahulu.");
      return;
    }
    if (!selectedProduct) {
      showMsg("Validasi", "Pilih produk terlebih dahulu.");
      return;
    }
    if (qty <= 0) {
      showMsg("Validasi", "Jumlah diserahkan minimal 1 botol.");
      return;
    }
    if (qty > selectedProduct.warehouseStock) {
      showMsg("Stok Kurang", `Stok gudang hanya ${selectedProduct.warehouseStock} botol.`);
      return;
    }
    setSubmitting(true);
    try {
      await transferWarehouseToSales(selectedSalesId, selectedProduct.id, qty);
      // Kirim Remote Push ke HP Sales penerima stok (bukan ke HP Owner sendiri)
      void notifyUserRemote(
        selectedSalesId,
        "Stok Baru Diterima dari Owner",
        `Owner menyerahkan ${qty} botol ${selectedProduct.name} ke stok bawaan Anda.`,
        "/sales/pickup"
      );
      // Cek stok gudang secara real-time setelah penyerahan
      void notifyLowStockIfNeeded({
        role: "owner",
        items: [{ name: selectedProduct.name, qty: remainingWarehouse }],
      });
      showMsg(
        "Berhasil",
        `${qty} botol ${selectedProduct.name} diserahkan ke ${selectedSales?.fullName ?? "sales"}.`
      );
      router.back();
    } catch (err: any) {
      showMsg("Gagal Serah Stok", err?.message || "Terjadi kesalahan.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title="Serahkan Stok ke Sales"
        subtitle="Catat penyerahan stok gudang ke sales"
        showBack
      />
      <SheetBody>
        <View style={s.body}>
          {/* Pilih Sales */}
          <View style={s.card}>
            <View style={s.cardRow}>
              <View style={[s.iconBox, { backgroundColor: C.primaryContainer }]}>
                <AppIcon name="person" size={18} color={C.primary} />
              </View>
              <Text style={s.cardLabel}>Pilih Sales</Text>
            </View>
            <Pressable onPress={() => setSalesPickerOpen(true)} style={s.dropdownBtn}>
              <Text style={s.dropdownText}>
                {selectedSales ? selectedSales.fullName : "Pilih sales..."}
              </Text>
              <AppIcon name="chevron-down" size={18} color={C.muted} />
            </Pressable>
          </View>

          {/* Pilih Produk */}
          <View style={s.card}>
            <View style={s.cardRow}>
              <View style={[s.iconBox, { backgroundColor: C.warningBg }]}>
                <AppIcon name="bottle" size={18} color={C.onWarning} />
              </View>
              <Text style={s.cardLabel}>Pilih Produk</Text>
            </View>
            <Pressable onPress={() => setProductPickerOpen(true)} style={s.dropdownBtn}>
              <Text style={s.dropdownText}>
                {selectedProduct ? `${selectedProduct.name} ${selectedProduct.sizeMl} ml` : "Pilih produk..."}
              </Text>
              <AppIcon name="chevron-down" size={18} color={C.muted} />
            </Pressable>
          </View>

          {/* Jumlah Diserahkan */}
          <View style={s.card}>
            <View style={s.cardRow}>
              <View style={[s.iconBox, { backgroundColor: C.successBg }]}>
                <AppIcon name="inventory" size={18} color={C.success} />
              </View>
              <Text style={s.cardLabel}>Jumlah Diserahkan (botol)</Text>
            </View>
            <View style={s.stepperRow}>
              <Pressable
                onPress={() => setQty((q) => Math.max(1, q - 5))}
                style={s.stepCircle}
              >
                <Text style={s.stepSign}>−</Text>
              </Pressable>
              <TextInput
                style={s.qtyInput}
                value={String(qty)}
                onChangeText={(v) => setQty(Math.max(0, Number(v.replace(/[^0-9]/g, "")) || 0))}
                keyboardType="numeric"
                textAlign="center"
              />
              <Pressable
                onPress={() => setQty((q) => q + 5)}
                style={s.stepCircle}
              >
                <Text style={s.stepSign}>+</Text>
              </Pressable>
            </View>
          </View>

          {/* Sisa Stok Gudang */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <View style={s.cardRow}>
                <View style={[s.iconBox, { backgroundColor: C.primaryContainer }]}>
                  <AppIcon name="store" size={18} color={C.primary} />
                </View>
                <Text style={s.sisaLabel}>Sisa Stok Gudang</Text>
              </View>
              <Text style={s.sisaValue}>{remainingWarehouse.toLocaleString("id-ID")} botol</Text>
            </View>
          </View>

          <View style={{ flex: 1 }} />

          <Pressable
            onPress={() => void handleSubmit()}
            disabled={submitting}
            style={({ pressed }) => [s.submitBtn, pressed && { opacity: 0.88 }]}
          >
            <Text style={s.submitText}>{submitting ? "Memproses..." : "Serahkan"}</Text>
          </Pressable>
        </View>
      </SheetBody>

      <FormSheetModal visible={salesPickerOpen} onClose={() => setSalesPickerOpen(false)}>
        <View style={s.pickerSheet}>
          <Text style={s.pickerTitle}>Pilih Sales Aktif</Text>
          {salesAccounts.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => {
                setSelectedSalesId(item.id);
                setSalesPickerOpen(false);
              }}
              style={[s.pickerItem, item.id === selectedSalesId && s.pickerItemActive]}
            >
              <Text style={s.pickerItemText}>{item.fullName}</Text>
            </Pressable>
          ))}
        </View>
      </FormSheetModal>

      <FormSheetModal visible={productPickerOpen} onClose={() => setProductPickerOpen(false)}>
        <View style={s.pickerSheet}>
          <Text style={s.pickerTitle}>Pilih Produk Gudang</Text>
          {products.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => {
                setSelectedProductId(item.id);
                setProductPickerOpen(false);
              }}
              style={[s.pickerItem, item.id === selectedProductId && s.pickerItemActive]}
            >
              <Text style={s.pickerItemText}>
                {item.name} {item.sizeMl} ml (Stok: {item.warehouseStock} btl)
              </Text>
            </Pressable>
          ))}
        </View>
      </FormSheetModal>
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  body: {
    flex: 1,
    padding: 16,
    gap: 12,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 10,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  cardLabel: {
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  dropdownBtn: {
    backgroundColor: C.surface,
    borderRadius: 9999,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dropdownText: {
    fontSize: 14,
    fontFamily: FontFamily.bodyMedium,
    color: C.onSurface,
  },
  stepperRow: {
    backgroundColor: C.surface,
    borderRadius: 9999,
    padding: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.outline,
    justifyContent: "center",
    alignItems: "center",
  },
  stepSign: {
    fontSize: 20,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
  },
  qtyInput: {
    fontSize: 22,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    minWidth: 80,
  },
  sisaLabel: {
    fontSize: 13,
    fontFamily: FontFamily.bodyMedium,
    color: C.muted,
  },
  sisaValue: {
    fontSize: 16,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  submitBtn: {
    backgroundColor: C.primary,
    borderRadius: 9999,
    paddingVertical: 15,
    alignItems: "center",
    marginBottom: 8,
  },
  submitText: {
    color: C.onPrimary,
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
  },
  pickerSheet: {
    padding: 20,
    maxHeight: 360,
    gap: 10,
  },
  pickerTitle: {
    fontSize: 16,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  pickerItem: {
    padding: 12,
    borderRadius: 12,
  },
  pickerItemActive: {
    backgroundColor: C.primaryContainer,
  },
  pickerItemText: {
    fontSize: 14,
    fontFamily: FontFamily.bodySemiBold,
    color: C.onSurface,
  },
});
