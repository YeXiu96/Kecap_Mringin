import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { getProductImage } from "@/constants/productImages";
import { useAuth } from "@/context/AuthContext";
import {
  deleteOrder,
  getLocalOrders,
  subscribeOrders,
  syncOrders,
  updateOrderStatus,
} from "@/services/orderHistoryService";
import { restoreProductStock } from "@/services/orderService";
import { OrderReceipt, OrderStatus } from "@/types/order";
import { formatOrderCode } from "@/utils/formatters";

function showConfirmDialog(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
  } else {
    Alert.alert(title, message, [
      { text: "Batal", style: "cancel" },
      { text: "Ya, Lanjutkan", style: "destructive", onPress: onConfirm },
    ]);
  }
}

export default function OrderHistoryScreen() {
  const { user } = useAuth();
  const [orders, setOrders] = useState<OrderReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<"ALL" | "CONFIRMED" | "COMPLETED">("ALL");

  const loadData = useCallback(() => {
    let isMounted = true;
    const showLocalOrders = () => {
      getLocalOrders(user?.id)
        .then((data) => {
          if (isMounted) setOrders(data);
        })
        .catch((err) => {
          console.warn("Gagal mengambil riwayat pesanan:", err);
        })
        .finally(() => {
          if (isMounted) setLoading(false);
        });
    };

    showLocalOrders();
    const unsubscribe = subscribeOrders(showLocalOrders);
    void syncOrders(user?.id);

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [user?.id]);

  useFocusEffect(loadData);

  const onRefresh = () => {
    setRefreshing(true);
    syncOrders(user?.id, { retryFailed: true })
      .catch((err) => console.warn("Gagal refresh:", err))
      .finally(() => setRefreshing(false));
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  // Operasi UPDATE (Tandai Selesai)
  const handleMarkCompleted = (orderId: string) => {
    showConfirmDialog(
      "Selesaikan Pesanan",
      "Apakah produk ini sudah Anda terima dengan baik?",
      async () => {
        await updateOrderStatus(orderId, "COMPLETED", user?.id);
        setOrders((prev) =>
          prev.map((o) => (o.orderId === orderId ? { ...o, status: "COMPLETED" as OrderStatus } : o))
        );
      }
    );
  };

  // Operasi DELETE (Batalkan Pesanan & Kembalikan Stok)
  const handleCancelOrder = (item: OrderReceipt) => {
    showConfirmDialog(
      "Batalkan Pesanan",
      `Apakah Anda yakin ingin membatalkan pesanan ${formatOrderCode(item.orderId)}? Stok akan dikembalikan ke gudang.`,
      async () => {
        await deleteOrder(item.orderId, user?.id);
        restoreProductStock(item.productName, item.quantity);
        setOrders((prev) => prev.filter((o) => o.orderId !== item.orderId));
      }
    );
  };

  const filteredOrders = orders.filter((o) => {
    if (filterTab === "ALL") return true;
    return o.status === filterTab;
  });

  const renderOrderItem = ({ item }: { item: OrderReceipt }) => {
    const isExpanded = expandedId === item.orderId;
    const isCompleted = item.status === "COMPLETED";

    const formattedDate = item.createdAt
      ? new Date(item.createdAt).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : item.timestamp;

    return (
      <View style={s.orderCard}>
        {/* Header Kartu */}
        <View style={s.cardHeader}>
          <View>
            <Text style={s.orderIdText}>{formatOrderCode(item.orderId)}</Text>
            <Text style={s.dateText}>
              {formattedDate} • {item.timestamp}
            </Text>
            {item.syncState && (
              <Text style={[s.syncText, item.syncState === "failed" && s.syncFailedText]}>
                {item.syncState === "failed"
                  ? "Gagal dikirim, tarik ke bawah untuk mencoba lagi"
                  : "Menunggu sinkronisasi"}
              </Text>
            )}
          </View>
          <View
            style={[
              s.statusBadge,
              isCompleted ? s.statusCompletedBadge : s.statusConfirmedBadge,
            ]}
          >
            <Text
              style={[
                s.statusText,
                isCompleted ? s.statusCompletedText : s.statusConfirmedText,
              ]}
            >
              {isCompleted ? "✓ Selesai" : "● Diproses"}
            </Text>
          </View>
        </View>

        <View style={s.cardDivider} />

        {/* Ringkasan Barang */}
        <View style={s.itemRow}>
          <View style={s.bottleIconBox}>
            <Image
              source={getProductImage(item.productName)}
              style={s.bottleImage}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          </View>
          <View style={s.itemDetails}>
            <Text style={s.productName}>{item.productName}</Text>
            <Text style={s.quantityText}>{item.quantity} Botol</Text>
          </View>
          <View style={s.priceBox}>
            <Text style={s.priceLabel}>Total Bayar</Text>
            <Text style={s.priceValue}>Rp {item.finalPrice.toLocaleString("id-ID")}</Text>
          </View>
        </View>

        {/* Rincian Tambahan (Expandable) */}
        {isExpanded && (
          <View style={s.expandedBox}>
            <View style={s.detailLine}>
              <Text style={s.detailLabel}>Subtotal:</Text>
              <Text style={s.detailVal}>Rp {item.subtotal.toLocaleString("id-ID")}</Text>
            </View>
            {item.discountAmount > 0 && (
              <View style={s.detailLine}>
                <Text style={[s.detailLabel, { color: AppTheme.colors.success }]}>
                  Diskon Kupon:
                </Text>
                <Text style={[s.detailVal, { color: AppTheme.colors.success, fontWeight: "700" }]}>
                  -Rp {item.discountAmount.toLocaleString("id-ID")}
                </Text>
              </View>
            )}
            <View style={s.detailLine}>
              <Text style={[s.detailLabel, { fontWeight: "800" }]}>Total Akhir:</Text>
              <Text style={[s.detailVal, { fontWeight: "900", color: AppTheme.colors.primary }]}>
                Rp {item.finalPrice.toLocaleString("id-ID")}
              </Text>
            </View>
            <View style={s.detailLine}>
              <Text style={s.detailLabel}>Pemesan:</Text>
              <Text style={s.detailVal}>{user?.email || "Akun Tamu"}</Text>
            </View>
          </View>
        )}

        {/* Action Button Row */}
        <View style={s.actionRow}>
          <Pressable onPress={() => toggleExpand(item.orderId)} style={s.expandBtn}>
            <Text style={s.expandBtnText}>
              {isExpanded ? "▲ Tutup Rincian" : "▼ Lihat Struk"}
            </Text>
          </Pressable>

          <View style={s.btnRightGroup}>
            {!isCompleted && (
              <Pressable
                onPress={() => handleMarkCompleted(item.orderId)}
                style={({ pressed }) => [s.completeBtn, pressed && s.btnPressed]}
              >
                <Text style={s.completeBtnText}>✓ Diterima</Text>
              </Pressable>
            )}

            <Pressable
              onPress={() => handleCancelOrder(item)}
              style={({ pressed }) => [s.cancelBtn, pressed && s.btnPressed]}
            >
              <Text style={s.cancelBtnText}>✕ Batal</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={s.container}>
      <View style={s.mobileFrame}>
        {/* Header Bar */}
        <View style={s.headerBar}>
          <Pressable onPress={handleBack} style={s.backBtn}>
            <Text style={s.backBtnText}>← Kembali</Text>
          </Pressable>
          <Text style={s.headerTitle}>Riwayat Pesanan</Text>
          <View style={{ width: 60 }} />
        </View>

      {/* Filter Tabs */}
      <View style={s.filterContainer}>
        <Pressable
          style={[s.filterPill, filterTab === "ALL" && s.filterPillActive]}
          onPress={() => setFilterTab("ALL")}
        >
          <Text style={[s.filterText, filterTab === "ALL" && s.filterTextActive]}>
            Semua ({orders.length})
          </Text>
        </Pressable>

        <Pressable
          style={[s.filterPill, filterTab === "CONFIRMED" && s.filterPillActive]}
          onPress={() => setFilterTab("CONFIRMED")}
        >
          <Text style={[s.filterText, filterTab === "CONFIRMED" && s.filterTextActive]}>
            Diproses ({orders.filter((o) => o.status === "CONFIRMED").length})
          </Text>
        </Pressable>

        <Pressable
          style={[s.filterPill, filterTab === "COMPLETED" && s.filterPillActive]}
          onPress={() => setFilterTab("COMPLETED")}
        >
          <Text style={[s.filterText, filterTab === "COMPLETED" && s.filterTextActive]}>
            Selesai ({orders.filter((o) => o.status === "COMPLETED").length})
          </Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={s.centerBox}>
          <ActivityIndicator size="large" color={AppTheme.colors.primary} />
          <Text style={s.loadingText}>Memuat riwayat transaksi...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredOrders}
          keyExtractor={(item) => item.orderId}
          renderItem={renderOrderItem}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={5}
          removeClippedSubviews={Platform.OS === "android"}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[AppTheme.colors.primary]}
            />
          }
          ListEmptyComponent={
            <View style={s.emptyContainer}>
              <Text style={s.emptyIcon}>📦</Text>
              <Text style={s.emptyTitle}>Belum Ada Pesanan</Text>
              <Text style={s.emptyDesc}>
                {filterTab === "ALL"
                  ? "Anda belum pernah memesan produk Kecap Mringin. Kunjungi katalog untuk memilih varian terbaik!"
                  : "Tidak ada pesanan dengan status ini."}
              </Text>
              {filterTab === "ALL" && (
                <Pressable onPress={() => router.replace("/")} style={s.shopNowBtn}>
                  <Text style={s.shopNowText}>🛒 Belanja Sekarang</Text>
                </Pressable>
              )}
            </View>
          }
        />
      )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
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
    paddingTop: Platform.OS === "ios" ? 54 : 20,
    paddingHorizontal: 16,
    paddingBottom: 16,
    backgroundColor: AppTheme.colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backBtn: {
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: AppTheme.radius.sm,
  },
  backBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13,
  },
  headerTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "900",
  },
  filterContainer: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
    backgroundColor: AppTheme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: AppTheme.colors.border,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: AppTheme.radius.pill,
    backgroundColor: AppTheme.colors.bgSubtle,
  },
  filterPillActive: {
    backgroundColor: AppTheme.colors.primary,
  },
  filterText: {
    fontSize: 12,
    fontWeight: "700",
    color: AppTheme.colors.textSecondary,
  },
  filterTextActive: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  loadingText: {
    marginTop: 12,
    color: AppTheme.colors.textSecondary,
    fontWeight: "700",
    fontSize: 13,
  },
  orderCard: {
    backgroundColor: AppTheme.colors.surface,
    borderRadius: AppTheme.radius.xl,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    ...AppTheme.shadows.sm,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  orderIdText: {
    fontSize: 15,
    fontWeight: "900",
    color: AppTheme.colors.primary,
    letterSpacing: 0.5,
  },
  dateText: {
    fontSize: 12,
    color: AppTheme.colors.textMuted,
    marginTop: 2,
  },
  syncText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#B45309",
    marginTop: 4,
  },
  syncFailedText: {
    color: "#B91C1C",
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: AppTheme.radius.sm,
  },
  statusConfirmedBadge: {
    backgroundColor: AppTheme.colors.accentLight,
  },
  statusCompletedBadge: {
    backgroundColor: AppTheme.colors.successBg,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "800",
  },
  statusConfirmedText: {
    color: AppTheme.colors.accent,
  },
  statusCompletedText: {
    color: AppTheme.colors.success,
  },
  cardDivider: {
    height: 1,
    backgroundColor: AppTheme.colors.borderLight,
    marginVertical: 12,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  bottleIconBox: {
    width: 48,
    height: 48,
    borderRadius: AppTheme.radius.md,
    backgroundColor: AppTheme.colors.bgSubtle,
    overflow: "hidden",
    marginRight: 12,
  },
  bottleImage: {
    width: "100%",
    height: "100%",
  },
  itemDetails: {
    flex: 1,
  },
  productName: {
    fontSize: 15,
    fontWeight: "800",
    color: AppTheme.colors.textPrimary,
  },
  quantityText: {
    fontSize: 12,
    color: AppTheme.colors.textSecondary,
    marginTop: 2,
  },
  priceBox: {
    alignItems: "flex-end",
  },
  priceLabel: {
    fontSize: 11,
    color: AppTheme.colors.textMuted,
  },
  priceValue: {
    fontSize: 16,
    fontWeight: "900",
    color: AppTheme.colors.primary,
    marginTop: 1,
  },
  expandedBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: AppTheme.colors.borderLight,
    backgroundColor: AppTheme.colors.surfaceAlt,
    padding: 12,
    borderRadius: AppTheme.radius.md,
    gap: 6,
  },
  detailLine: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  detailLabel: {
    fontSize: 12,
    color: AppTheme.colors.textSecondary,
  },
  detailVal: {
    fontSize: 12,
    color: AppTheme.colors.textPrimary,
    fontWeight: "600",
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: AppTheme.colors.borderLight,
  },
  expandBtn: {
    paddingVertical: 6,
  },
  expandBtnText: {
    fontSize: 12,
    color: AppTheme.colors.accent,
    fontWeight: "800",
  },
  btnRightGroup: {
    flexDirection: "row",
    gap: 8,
  },
  completeBtn: {
    backgroundColor: AppTheme.colors.successBg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: AppTheme.radius.sm,
    borderWidth: 1,
    borderColor: AppTheme.colors.successBorder,
  },
  completeBtnText: {
    fontSize: 11,
    fontWeight: "800",
    color: AppTheme.colors.success,
  },
  cancelBtn: {
    backgroundColor: AppTheme.colors.dangerBg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: AppTheme.radius.sm,
    borderWidth: 1,
    borderColor: AppTheme.colors.dangerBorder,
  },
  cancelBtnText: {
    fontSize: 11,
    fontWeight: "800",
    color: AppTheme.colors.danger,
  },
  btnPressed: {
    transform: [{ scale: 0.95 }],
  },
  emptyContainer: {
    alignItems: "center",
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: AppTheme.colors.textPrimary,
    marginBottom: 6,
  },
  emptyDesc: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
    textAlign: "center",
    lineHeight: 18,
    marginBottom: 20,
  },
  shopNowBtn: {
    backgroundColor: AppTheme.colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: AppTheme.radius.md,
  },
  shopNowText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
});
