import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { AppTheme } from "@/constants/appTheme";
import { getProductImage } from "@/constants/productImages";
import { productData } from "@/constants/productData";
import { useAuth } from "@/context/AuthContext";
import { saveOrder } from "@/services/orderHistoryService";
import { processOrderTransaction, validatePromoCode } from "@/services/orderService";
import { OrderReceipt, PromoDiscount } from "@/types/order";
import {
  isGlobalHapticsEnabled,
  setGlobalHapticsEnabled,
  triggerNotification,
  triggerSelection,
} from "@/utils/haptics";

function showAlert(title: string, message: string, onOk?: () => void) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
    }
    if (onOk) onOk();
  } else {
    Alert.alert(title, message, [{ text: "OK", onPress: onOk }]);
  }
}

export default function ProductDetailScreen() {
  const { user } = useAuth();
  const params = useLocalSearchParams<{
    id?: string;
    name?: string;
    price?: string;
    variant?: string;
    inStock?: string;
    stock?: string;
    sizeMl?: string;
  }>();

  const foundProduct = productData.find((p) => p.id === (params.id || "1"));
  const initialStock = foundProduct
    ? foundProduct.stock
    : params.stock !== undefined
      ? Number(params.stock)
      : params.inStock === "false"
        ? 0
        : 5;
  const numericPrice = params.price ? Number(params.price) : 15000;

  const [currentStock, setCurrentStock] = useState(initialStock);
  const [quantity, setQuantity] = useState(1);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<PromoDiscount | null>(null);
  const [checkingPromo, setCheckingPromo] = useState(false);
  const [isProcessingOrder, setIsProcessingOrder] = useState(false);
  const [orderReceipt, setOrderReceipt] = useState<OrderReceipt | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [hapticsEnabled, setHapticsEnabled] = useState(isGlobalHapticsEnabled());

  const handleToggleHaptics = async (val: boolean) => {
    setHapticsEnabled(val);
    setGlobalHapticsEnabled(val);
    if (val) {
      await triggerSelection(true);
    }
  };

  const isAvailable = currentStock > 0;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const handleCheckPromo = () => {
    setCheckingPromo(true);
    validatePromoCode(promoInput)
      .then((promoResult) => {
        setAppliedPromo(promoResult);
        triggerNotification(Haptics.NotificationFeedbackType.Success, hapticsEnabled);
        showAlert(
          "Promo Berhasil! 🎉",
          `${promoResult.description}\nPotongan diskon ${promoResult.discountPercent}% diterapkan.`,
        );
      })
      .catch((error: Error) => {
        setAppliedPromo(null);
        triggerNotification(Haptics.NotificationFeedbackType.Error, hapticsEnabled);
        showAlert("Promo Gagal ❌", error.message);
      })
      .finally(() => {
        setCheckingPromo(false);
      });
  };

  const handleOrder = () => {
    setOrderError(null);
    setOrderReceipt(null);
    setIsProcessingOrder(true);

    processOrderTransaction({
      productId: params.id || "1",
      productName: params.name || "Kecap Mringin",
      quantity,
      unitPrice: numericPrice,
      promoCode: appliedPromo?.code,
    })
      .then((receipt) => {
        setCurrentStock(receipt.remainingStock);
        setOrderReceipt(receipt);
        saveOrder(receipt, user?.id);
        return receipt;
      })
      .then(() => {
        setOrderError(null);
        triggerNotification(Haptics.NotificationFeedbackType.Success, hapticsEnabled);
      })
      .catch((err: Error) => {
        setOrderReceipt(null);
        setOrderError(err.message);
        triggerNotification(Haptics.NotificationFeedbackType.Error, hapticsEnabled);
      })
      .finally(() => {
        setIsProcessingOrder(false);
      });
  };

  const calculatedSubtotal = quantity * numericPrice;
  const discountVal = appliedPromo ? (calculatedSubtotal * appliedPromo.discountPercent) / 100 : 0;
  const grandTotal = Math.max(0, calculatedSubtotal - discountVal);

  return (
    <View style={s.pageWrapper}>
      <View style={s.mobileFrame}>
        <View style={s.headerBar}>
          <Pressable onPress={handleBack} style={s.backBtn}>
            <Text style={s.backBtnText}>← Kembali</Text>
          </Pressable>
          <Text style={s.headerTitle}>Detail Produk</Text>
          <View style={{ width: 64 }} />
        </View>

        <ScrollView
          style={s.scrollArea}
          contentContainerStyle={s.contentContainer}
          showsVerticalScrollIndicator={false}
        >
          {/* Hero Product Info Card */}
          <View style={s.card}>
            <View style={s.productHeroRow}>
              <View style={s.heroIconBox}>
                <Image
                  source={getProductImage(
                    (params.name || "").toLowerCase().includes("pedas") ? "pedas" : params.variant,
                  )}
                  style={s.heroImage}
                  resizeMode="cover"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.productTitle}>{params.name || "Kecap Mringin"}</Text>
                <View style={s.pillRow}>
                  <View style={s.variantBadge}>
                    <Text style={s.variantText}>{params.variant || "Tradisional"}</Text>
                  </View>
                  {params.sizeMl ? (
                    <View style={s.sizeBadge}>
                      <Text style={s.sizeText}>{params.sizeMl} ml</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>

            <View style={s.stockPriceRow}>
              <View style={[s.stockPill, isAvailable ? s.stockPillAvailable : s.stockPillEmpty]}>
                <Text style={[s.stockPillText, isAvailable ? s.stockTextAvailable : s.stockTextEmpty]}>
                  {isAvailable ? `● Tersedia (${currentStock} botol)` : "● Stok Habis"}
                </Text>
              </View>

              <Text style={s.priceText}>Rp {numericPrice.toLocaleString("id-ID")}</Text>
            </View>

            <View style={s.divider} />

            <Text style={s.descHeading}>Deskripsi Resep Warisan</Text>
            <Text style={s.descBody}>
              Kecap Mringin diolah secara turun-temurun menggunakan fermentasi alami kedelai hitam
              premium khas Blitar dan gula kelapa organik. Menghadirkan rasa gurih, kental legit,
              dan aroma wangi khas untuk masakan Nusantara.
            </Text>
          </View>

          {/* Order Configuration Card */}
          <View style={s.card}>
            <Text style={s.sectionTitle}>Pengaturan Pemesanan</Text>

            <View style={s.quantityRow}>
              <Text style={s.fieldLabel}>Jumlah Botol:</Text>
              <View style={s.counterBox}>
                <Pressable
                  onPress={() => {
                    triggerSelection(hapticsEnabled);
                    setQuantity((q) => Math.max(1, q - 1));
                  }}
                  style={({ pressed }) => [s.counterBtn, pressed && s.counterBtnPressed]}
                >
                  <Text style={s.counterBtnText}>−</Text>
                </Pressable>
                <Text style={s.quantityText}>{quantity}</Text>
                <Pressable
                  onPress={() => {
                    triggerSelection(hapticsEnabled);
                    setQuantity((q) => q + 1);
                  }}
                  style={({ pressed }) => [s.counterBtn, pressed && s.counterBtnPressed]}
                >
                  <Text style={s.counterBtnText}>+</Text>
                </Pressable>
              </View>
            </View>

            {/* Toggle Haptic Feedback (MODUL 5: expo-haptics) */}
            <View style={s.switchRow}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={s.switchLabel}>Getaran Haptik (expo-haptics)</Text>
                <Text style={s.switchSub}>
                  {hapticsEnabled ? "Aktif saat tekan stepper, promo, & pesan" : "Getaran dimatikan"}
                </Text>
              </View>
              <Switch
                value={hapticsEnabled}
                onValueChange={handleToggleHaptics}
                trackColor={{ false: "#D6D3D1", true: "#F59E0B" }}
                thumbColor={hapticsEnabled ? AppTheme.colors.primary : "#9E978E"}
              />
            </View>

            <Text style={[s.fieldLabel, { marginTop: 14 }]}>
              Kupon Promo (Coba:{" "}
              <Text style={{ color: AppTheme.colors.accent, fontWeight: "800" }}>MRINGIN20</Text>):
            </Text>
            <View style={s.promoInputRow}>
              <TextInput
                placeholder="Masukkan kode promo..."
                placeholderTextColor={AppTheme.colors.textMuted}
                value={promoInput}
                onChangeText={setPromoInput}
                autoCapitalize="characters"
                style={s.promoInput}
              />
              <Pressable
                onPress={handleCheckPromo}
                disabled={checkingPromo}
                style={({ pressed }) => [s.promoButton, pressed && s.promoButtonPressed]}
              >
                {checkingPromo ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={s.promoButtonText}>Terapkan</Text>
                )}
              </Pressable>
            </View>

            {appliedPromo && (
              <View style={s.appliedBadge}>
                <Text style={s.appliedText}>
                  ✓ {appliedPromo.description} (-{appliedPromo.discountPercent}%)
                </Text>
              </View>
            )}

            <View style={s.summaryBox}>
              <View style={s.summaryLine}>
                <Text style={s.summaryLabel}>Subtotal ({quantity} botol):</Text>
                <Text style={s.summaryValue}>Rp {calculatedSubtotal.toLocaleString("id-ID")}</Text>
              </View>
              {discountVal > 0 && (
                <View style={s.summaryLine}>
                  <Text style={[s.summaryLabel, { color: AppTheme.colors.success }]}>
                    Potongan Promo:
                  </Text>
                  <Text style={[s.summaryValue, { color: AppTheme.colors.success }]}>
                    -Rp {discountVal.toLocaleString("id-ID")}
                  </Text>
                </View>
              )}
              <View style={s.summaryDivider} />
              <View style={s.summaryLine}>
                <Text style={s.totalLabel}>Total Akhir:</Text>
                <Text style={s.totalValue}>Rp {grandTotal.toLocaleString("id-ID")}</Text>
              </View>
            </View>
          </View>

          <Pressable
            onPress={handleOrder}
            style={({ pressed }) => [
              s.orderButton,
              isProcessingOrder && s.disabledButton,
              pressed && !isProcessingOrder && s.orderButtonPressed,
            ]}
            disabled={isProcessingOrder}
          >
            {isProcessingOrder ? (
              <View style={s.loadingRow}>
                <ActivityIndicator color="#FFFFFF" size="small" />
                <Text style={s.orderButtonText}>Mengecek Stok & Memproses...</Text>
              </View>
            ) : (
              <Text style={s.orderButtonText}>
                Pesan Sekarang ({quantity} Botol) • Rp {grandTotal.toLocaleString("id-ID")}
              </Text>
            )}
          </Pressable>

          <Modal
            visible={Boolean(orderReceipt || orderError)}
            transparent
            animationType="fade"
            onRequestClose={() => {
              setOrderReceipt(null);
              setOrderError(null);
            }}
          >
            <View style={s.modalOverlay}>
              {orderReceipt && (
                <View style={s.receiptCard}>
                  <View style={s.receiptBadgeIcon}>
                    <Text style={{ fontSize: 28 }}>🎉</Text>
                  </View>
                  <Text style={s.receiptHeaderTitle}>Transaksi Berhasil!</Text>
                  <Text style={s.receiptHeaderSub}>Pesanan Anda telah dikonfirmasi</Text>

                  <View style={s.dashedLine} />

                  <View style={s.receiptDetails}>
                    <View style={s.receiptRow}>
                      <Text style={s.receiptKey}>No. Pesanan</Text>
                      <Text style={s.receiptValBold}>{orderReceipt.orderId}</Text>
                    </View>
                    <View style={s.receiptRow}>
                      <Text style={s.receiptKey}>Produk</Text>
                      <Text style={s.receiptVal}>
                        {orderReceipt.productName} ({orderReceipt.quantity} botol)
                      </Text>
                    </View>
                    <View style={s.receiptRow}>
                      <Text style={s.receiptKey}>Sisa Stok Gudang</Text>
                      <Text style={s.receiptVal}>{orderReceipt.remainingStock} botol</Text>
                    </View>
                    <View style={s.receiptRow}>
                      <Text style={s.receiptKey}>Subtotal</Text>
                      <Text style={s.receiptVal}>
                        Rp {orderReceipt.subtotal.toLocaleString("id-ID")}
                      </Text>
                    </View>
                    {orderReceipt.discountAmount > 0 && (
                      <View style={s.receiptRow}>
                        <Text style={[s.receiptKey, { color: AppTheme.colors.success }]}>
                          Diskon Promo
                        </Text>
                        <Text
                          style={[s.receiptVal, { color: AppTheme.colors.success, fontWeight: "700" }]}
                        >
                          -Rp {orderReceipt.discountAmount.toLocaleString("id-ID")}
                        </Text>
                      </View>
                    )}
                    <View style={s.dashedLine} />
                    <View style={s.receiptRow}>
                      <Text style={s.totalKey}>Total Bayar</Text>
                      <Text style={s.totalValHighlight}>
                        Rp {orderReceipt.finalPrice.toLocaleString("id-ID")}
                      </Text>
                    </View>
                    <View style={s.receiptRow}>
                      <Text style={s.receiptKey}>Waktu</Text>
                      <Text style={s.receiptVal}>{orderReceipt.timestamp}</Text>
                    </View>
                  </View>

                  <Pressable
                    onPress={() => {
                      setOrderReceipt(null);
                      router.push("/orders" as any);
                    }}
                    style={({ pressed }) => [s.viewOrdersBtn, pressed && s.viewOrdersBtnPressed]}
                  >
                    <Text style={s.viewOrdersBtnText}>📜 Lihat Riwayat Pesanan Saya</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      setOrderReceipt(null);
                      router.replace("/");
                    }}
                    style={s.closeModalBtn}
                  >
                    <Text style={s.closeModalText}>Kembali ke Katalog</Text>
                  </Pressable>
                </View>
              )}

              {orderError && (
                <View style={s.errorCard}>
                  <Text style={{ fontSize: 32, marginBottom: 8 }}>⚠️</Text>
                  <Text style={s.errorTitle}>Transaksi Ditolak</Text>
                  <Text style={s.errorDesc}>{orderError}</Text>
                  <Pressable onPress={() => setOrderError(null)} style={s.errorCloseBtn}>
                    <Text style={s.errorCloseText}>Mengerti</Text>
                  </Pressable>
                </View>
              )}
            </View>
          </Modal>
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  pageWrapper: {
    flex: 1,
    backgroundColor: "#1F150E",
    alignItems: "center",
  },
  mobileFrame: {
    width: "100%",
    maxWidth: 480,
    flex: 1,
    backgroundColor: AppTheme.colors.bg,
    ...Platform.select({
      web: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 24,
      },
      default: {},
    }),
  },
  headerBar: {
    paddingTop: Platform.OS === "ios" ? 52 : 16,
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: "#2E1508",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backBtn: {
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: AppTheme.radius.sm,
  },
  backBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 12,
  },
  headerTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "900",
  },
  scrollArea: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: AppTheme.colors.surface,
    borderRadius: AppTheme.radius.xl,
    padding: 18,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    marginBottom: 16,
    ...AppTheme.shadows.md,
  },
  productHeroRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  heroIconBox: {
    width: 68,
    height: 68,
    borderRadius: AppTheme.radius.lg,
    backgroundColor: AppTheme.colors.bgSubtle,
    overflow: "hidden",
    marginRight: 14,
  },
  heroImage: {
    width: "100%",
    height: "100%",
  },
  productTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: AppTheme.colors.textPrimary,
    lineHeight: 24,
  },
  pillRow: {
    flexDirection: "row",
    gap: 6,
    marginTop: 6,
  },
  variantBadge: {
    backgroundColor: AppTheme.colors.bgSubtle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: AppTheme.radius.xs,
  },
  variantText: {
    fontSize: 11,
    fontWeight: "800",
    color: AppTheme.colors.textSecondary,
  },
  sizeBadge: {
    backgroundColor: AppTheme.colors.bgSubtle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: AppTheme.radius.xs,
  },
  sizeText: {
    fontSize: 11,
    fontWeight: "800",
    color: AppTheme.colors.textSecondary,
  },
  stockPriceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  stockPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: AppTheme.radius.sm,
  },
  stockPillAvailable: {
    backgroundColor: AppTheme.colors.successBg,
  },
  stockPillEmpty: {
    backgroundColor: AppTheme.colors.dangerBg,
  },
  stockPillText: {
    fontSize: 12,
    fontWeight: "800",
  },
  stockTextAvailable: {
    color: AppTheme.colors.success,
  },
  stockTextEmpty: {
    color: AppTheme.colors.danger,
  },
  priceText: {
    fontSize: 22,
    fontWeight: "900",
    color: AppTheme.colors.primary,
  },
  divider: {
    height: 1,
    backgroundColor: AppTheme.colors.borderLight,
    marginVertical: 14,
  },
  descHeading: {
    fontSize: 13,
    fontWeight: "800",
    color: AppTheme.colors.textPrimary,
    marginBottom: 4,
  },
  descBody: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
    lineHeight: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: AppTheme.colors.primary,
    marginBottom: 12,
  },
  quantityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: AppTheme.colors.textSecondary,
  },
  counterBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: AppTheme.colors.bgSubtle,
    borderRadius: AppTheme.radius.md,
    padding: 3,
    gap: 8,
  },
  counterBtn: {
    width: 36,
    height: 36,
    borderRadius: AppTheme.radius.sm,
    backgroundColor: AppTheme.colors.surface,
    justifyContent: "center",
    alignItems: "center",
    ...AppTheme.shadows.sm,
  },
  counterBtnPressed: {
    transform: [{ scale: 0.95 }],
  },
  counterBtnText: {
    fontSize: 18,
    fontWeight: "800",
    color: AppTheme.colors.primary,
  },
  quantityText: {
    fontSize: 16,
    fontWeight: "900",
    color: AppTheme.colors.textPrimary,
    minWidth: 24,
    textAlign: "center",
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: AppTheme.colors.surfaceAlt,
    padding: 12,
    borderRadius: AppTheme.radius.md,
    marginTop: 14,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: "800",
    color: AppTheme.colors.primary,
  },
  switchSub: {
    fontSize: 11,
    color: AppTheme.colors.textSecondary,
    marginTop: 2,
  },
  promoInputRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  promoInput: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: AppTheme.colors.border,
    borderRadius: AppTheme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: AppTheme.colors.textPrimary,
    backgroundColor: AppTheme.colors.surfaceAlt,
  },
  promoButton: {
    backgroundColor: AppTheme.colors.primary,
    paddingHorizontal: 16,
    borderRadius: AppTheme.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
  promoButtonPressed: {
    transform: [{ scale: 0.96 }],
  },
  promoButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13,
  },
  appliedBadge: {
    backgroundColor: AppTheme.colors.successBg,
    borderRadius: AppTheme.radius.sm,
    padding: 8,
    marginTop: 8,
  },
  appliedText: {
    color: AppTheme.colors.success,
    fontSize: 12,
    fontWeight: "700",
  },
  summaryBox: {
    marginTop: 14,
    backgroundColor: AppTheme.colors.surfaceAlt,
    borderRadius: AppTheme.radius.md,
    padding: 12,
    gap: 6,
  },
  summaryLine: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  summaryLabel: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: "600",
    color: AppTheme.colors.textPrimary,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: AppTheme.colors.borderLight,
    marginVertical: 4,
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: "800",
    color: AppTheme.colors.textPrimary,
  },
  totalValue: {
    fontSize: 17,
    fontWeight: "900",
    color: AppTheme.colors.primary,
  },
  orderButton: {
    backgroundColor: AppTheme.colors.accent,
    paddingVertical: 16,
    borderRadius: AppTheme.radius.xl,
    alignItems: "center",
    justifyContent: "center",
    ...AppTheme.shadows.md,
  },
  orderButtonPressed: {
    backgroundColor: AppTheme.colors.accentHover,
    transform: [{ scale: 0.98 }],
  },
  disabledButton: {
    opacity: 0.6,
  },
  orderButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  receiptCard: {
    backgroundColor: AppTheme.colors.surface,
    borderRadius: AppTheme.radius.xl,
    padding: 22,
    maxWidth: 380,
    width: "100%",
    alignItems: "center",
    ...AppTheme.shadows.lg,
  },
  receiptBadgeIcon: {
    width: 60,
    height: 60,
    borderRadius: AppTheme.radius.pill,
    backgroundColor: AppTheme.colors.successBg,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  receiptHeaderTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: AppTheme.colors.textPrimary,
  },
  receiptHeaderSub: {
    fontSize: 12,
    color: AppTheme.colors.textSecondary,
    marginTop: 2,
  },
  dashedLine: {
    height: 1,
    width: "100%",
    backgroundColor: AppTheme.colors.border,
    marginVertical: 12,
  },
  receiptDetails: {
    width: "100%",
    gap: 8,
  },
  receiptRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  receiptKey: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
  },
  receiptVal: {
    fontSize: 13,
    fontWeight: "600",
    color: AppTheme.colors.textPrimary,
  },
  receiptValBold: {
    fontSize: 13,
    fontWeight: "800",
    color: AppTheme.colors.primary,
  },
  totalKey: {
    fontSize: 14,
    fontWeight: "800",
    color: AppTheme.colors.textPrimary,
  },
  totalValHighlight: {
    fontSize: 16,
    fontWeight: "900",
    color: AppTheme.colors.success,
  },
  viewOrdersBtn: {
    backgroundColor: AppTheme.colors.primary,
    paddingVertical: 13,
    borderRadius: AppTheme.radius.md,
    width: "100%",
    alignItems: "center",
    marginTop: 16,
    ...AppTheme.shadows.sm,
  },
  viewOrdersBtnPressed: {
    transform: [{ scale: 0.98 }],
  },
  viewOrdersBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  closeModalBtn: {
    paddingVertical: 10,
    width: "100%",
    alignItems: "center",
    marginTop: 6,
  },
  closeModalText: {
    color: AppTheme.colors.textSecondary,
    fontSize: 13,
    fontWeight: "700",
  },
  errorCard: {
    backgroundColor: AppTheme.colors.surface,
    borderRadius: AppTheme.radius.xl,
    padding: 22,
    maxWidth: 360,
    width: "100%",
    alignItems: "center",
    ...AppTheme.shadows.lg,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: AppTheme.colors.danger,
    marginBottom: 6,
  },
  errorDesc: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
    textAlign: "center",
    lineHeight: 18,
    marginBottom: 16,
  },
  errorCloseBtn: {
    backgroundColor: AppTheme.colors.dangerBg,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: AppTheme.radius.md,
    borderWidth: 1,
    borderColor: AppTheme.colors.dangerBorder,
  },
  errorCloseText: {
    color: AppTheme.colors.danger,
    fontWeight: "800",
    fontSize: 13,
  },
});
