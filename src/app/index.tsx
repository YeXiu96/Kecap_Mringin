import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Modal,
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
import { MRINGIN_LOGO_IMAGE } from "@/constants/productImages";
import { useAuth } from "@/context/AuthContext";
import { calculateRemainingConsignment, canAccessOwnerFeature } from "@/services/domainRules";
import {
  fetchProducts,
  fetchSalesInventory,
  fetchStores,
  subscribeProducts,
  subscribeSalesInventory,
} from "@/services/inventoryService";
import { fetchNotes, NoteWithItems, subscribeNotes } from "@/services/noteService";
import { fetchSettlements, subscribeSettlements } from "@/services/settlementService";
import {
  getSyncStatus,
  subscribeSyncStatus,
  syncAll,
  SyncStatusSnapshot,
} from "@/services/syncService";
import { Product, SalesInventory, Settlement, Store } from "@/types/domain";

export default function IndexScreen() {
  const { user, profile, signOut } = useAuth();
  const isOwner = canAccessOwnerFeature(profile);
  const userId = user?.id;

  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<SalesInventory[]>([]);
  const [notes, setNotes] = useState<NoteWithItems[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>({
    pendingOutbox: 0,
    failedOutbox: 0,
    pendingMedia: 0,
  });
  const [refreshing, setRefreshing] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!userId) return;
    try {
      const [pr, inv, nt, st, sl, sync] = await Promise.all([
        fetchProducts().catch(() => []),
        fetchSalesInventory(isOwner ? undefined : userId).catch(() => []),
        fetchNotes().catch(() => []),
        fetchStores().catch(() => []),
        fetchSettlements(isOwner ? undefined : userId).catch(() => []),
        getSyncStatus(userId).catch(() => ({ pendingOutbox: 0, failedOutbox: 0, pendingMedia: 0 })),
      ]);
      setProducts(pr);
      setInventory(inv);
      setNotes(nt);
      setStores(st);
      setSettlements(sl);
      setSyncStatus(sync);
    } finally {
      setRefreshing(false);
    }
  }, [isOwner, userId]);

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
      const unsubProducts = subscribeProducts((p) => setProducts([...p]));
      const unsubInv = subscribeSalesInventory((i) => setInventory([...i]));
      const unsubNotes = subscribeNotes((n) => setNotes([...n]));
      const unsubSettle = subscribeSettlements((s) => setSettlements([...s]));
      const unsubSync = subscribeSyncStatus((st) => setSyncStatus(st));
      return () => {
        unsubProducts();
        unsubInv();
        unsubNotes();
        unsubSettle();
        unsubSync();
      };
    }, [loadDashboard])
  );

  const storeMap = useMemo(() => new Map(stores.map((s) => [s.id, s.name])), [stores]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const activeRedNotes = useMemo(
    () =>
      notes.filter(
        (n) =>
          n.note.colorStatus === "RED" &&
          n.note.lifecycleStatus === "ACTIVE" &&
          (isOwner || n.note.assignedSalesId === userId || n.note.creatorSalesId === userId)
      ),
    [notes, isOwner, userId]
  );

  const pendingSettlementsCount = useMemo(
    () => settlements.filter((s) => s.status === "PENDING").length,
    [settlements]
  );

  const totalSalesGood = useMemo(
    () => inventory.reduce((sum, item) => sum + item.goodQty, 0),
    [inventory]
  );

  const totalWarehouse = useMemo(
    () => products.reduce((sum, p) => sum + p.warehouseStock, 0),
    [products]
  );

  const fullName = profile?.fullName || user?.email?.split("@")[0] || "Pengguna";
  const userInitial = fullName.charAt(0).toUpperCase();

  const handleSignOut = () => {
    setIsProfileModalOpen(false);
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm("Apakah Anda yakin ingin keluar dari akun?")) {
        void signOut();
      }
    } else {
      Alert.alert("Keluar Akun", "Apakah Anda yakin ingin keluar dari akun?", [
        { text: "Batal", style: "cancel" },
        { text: "Keluar", style: "destructive", onPress: () => void signOut() },
      ]);
    }
  };

  return (
    <View style={s.pageWrapper}>
      <View style={s.mobileFrame}>
        {/* TOP APP BAR */}
        <View style={s.topAppBar}>
          <View style={s.brandRow}>
            <View style={s.logoCircle}>
              <Image
                source={MRINGIN_LOGO_IMAGE}
                style={s.logoImg}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            </View>
            <View>
              <Text style={s.brandTitle}>Nota Sales Mringin</Text>
              <Text style={s.brandSubtitle}>
                {isOwner ? "Mode Owner (Admin)" : "Mode Sales Lapangan"}
              </Text>
            </View>
          </View>

          <Pressable onPress={() => setIsProfileModalOpen(true)} style={s.avatarBtn}>
            <Text style={s.avatarInitial}>{userInitial}</Text>
          </Pressable>
        </View>

        <FlatList
          data={activeRedNotes}
          keyExtractor={(item) => item.note.id}
          contentContainerStyle={s.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void syncAll(userId, { retryFailed: true }).finally(() => void loadDashboard());
              }}
            />
          }
          ListHeaderComponent={
            <View style={s.headerSection}>
              {(syncStatus.pendingOutbox > 0 || syncStatus.pendingMedia > 0 || syncStatus.failedOutbox > 0) && (
                <Pressable
                  style={[s.syncBanner, syncStatus.failedOutbox > 0 && s.syncBannerError]}
                  onPress={() => void syncAll(userId, { retryFailed: true })}
                >
                  <Text style={s.syncText}>
                    {syncStatus.failedOutbox > 0
                      ? `${syncStatus.failedOutbox} data gagal sync. Ketuk untuk coba lagi.`
                      : `Antrean offline: ${syncStatus.pendingOutbox} data, ${syncStatus.pendingMedia} foto menunggu sinyal.`}
                  </Text>
                </Pressable>
              )}

              {/* RINGKASAN METRIK */}
              <View style={s.metricsRow}>
                <View style={s.metricCard}>
                  <Text style={s.metricValue}>{isOwner ? totalWarehouse : totalSalesGood}</Text>
                  <Text style={s.metricLabel}>{isOwner ? "Stok Gudang" : "Stok Bawaan"}</Text>
                </View>
                <View style={s.metricCard}>
                  <Text style={[s.metricValue, { color: "#B42318" }]}>{activeRedNotes.length}</Text>
                  <Text style={s.metricLabel}>Nota Merah</Text>
                </View>
                <View style={s.metricCard}>
                  <Text style={[s.metricValue, { color: "#1E7D44" }]}>{pendingSettlementsCount}</Text>
                  <Text style={s.metricLabel}>Setoran Pending</Text>
                </View>
              </View>

              {/* AKSI CEPAT SESUAI ROLE */}
              <View style={s.actionsGrid}>
                {isOwner ? (
                  <>
                    <Pressable style={[s.actionBtn, { backgroundColor: "#3D1700" }]} onPress={() => router.push("/owner/products" as any)}>
                      <Text style={s.actionText}>🏭 Produk & Serah Stok</Text>
                    </Pressable>
                    <Pressable style={[s.actionBtn, { backgroundColor: "#8B3A1A" }]} onPress={() => router.push("/owner/handover" as any)}>
                      <Text style={s.actionText}>🔄 Pindah Tugas Tagih</Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable style={[s.actionBtn, { backgroundColor: "#C87D20" }]} onPress={() => router.push("/notes/create" as any)}>
                    <Text style={s.actionText}>📝 Buat Nota Distribusi</Text>
                  </Pressable>
                )}
                <Pressable style={[s.actionBtn, { backgroundColor: "#5C2A0E" }]} onPress={() => router.push("/notes" as any)}>
                  <Text style={s.actionText}>📋 Daftar Tagihan & Nota</Text>
                </Pressable>
                <Pressable style={[s.actionBtn, { backgroundColor: "#1E7D44" }]} onPress={() => router.push("/settlements" as any)}>
                  <Text style={s.actionText}>💰 Setoran Harian</Text>
                </Pressable>
              </View>

              {!isOwner && inventory.length > 0 && (
                <View style={s.stockBox}>
                  <Text style={s.sectionTitle}>Stok Bawaan Anda</Text>
                  {inventory.map((inv) => (
                    <Text key={inv.productId} style={s.stockRow}>
                      • {productMap.get(inv.productId)?.name || "Produk"}: {inv.goodQty} layak, {inv.damagedQty} rusak
                    </Text>
                  ))}
                </View>
              )}

              <Text style={[s.sectionTitle, { marginTop: 6 }]}>Nota Merah (Tagihan Aktif)</Text>
            </View>
          }
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>Tidak ada nota merah yang belum selesai.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const remaining = item.items.reduce(
              (sum, it) => sum + calculateRemainingConsignment(it),
              0
            );
            return (
              <Pressable
                style={s.noteCard}
                onPress={() => router.push(`/notes/${item.note.id}` as any)}
              >
                <View style={s.noteTop}>
                  <Text style={s.storeName}>{storeMap.get(item.note.storeId) || "Toko"}</Text>
                  <View style={s.redBadge}>
                    <Text style={s.redBadgeText}>MERAH</Text>
                  </View>
                </View>
                <Text style={s.noteMeta}>Sisa titipan: {remaining} botol</Text>
              </Pressable>
            );
          }}
        />

        {/* PROFILE MODAL */}
        <Modal
          visible={isProfileModalOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setIsProfileModalOpen(false)}
        >
          <Pressable style={s.modalBackdrop} onPress={() => setIsProfileModalOpen(false)}>
            <Pressable style={s.profileSheet} onPress={(e) => e.stopPropagation()}>
              <Text style={s.profileName}>{fullName}</Text>
              <Text style={s.profileRole}>{isOwner ? "OWNER / ADMIN" : "SALES"}</Text>
              <Text style={s.profileEmail}>{user?.email}</Text>
              <Pressable style={s.logoutBtn} onPress={handleSignOut}>
                <Text style={s.logoutText}>Keluar Akun</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  pageWrapper: { flex: 1, backgroundColor: "#EFEAE2", alignItems: "center" },
  mobileFrame: { flex: 1, width: "100%", maxWidth: 480, backgroundColor: "#F8F6F1" },
  topAppBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "#3D1700",
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoCircle: { width: 40, height: 40, borderRadius: 20, overflow: "hidden", backgroundColor: "#FFF" },
  logoImg: { width: 40, height: 40 },
  brandTitle: { color: "#FFF", fontWeight: "800", fontSize: 16 },
  brandSubtitle: { color: "#E6D5C3", fontSize: 11, fontWeight: "600" },
  avatarBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: AppTheme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: { color: "#FFF", fontWeight: "800", fontSize: 15 },
  listContent: { padding: 14, paddingBottom: 40 },
  headerSection: { gap: 12, marginBottom: 10 },
  syncBanner: { backgroundColor: "#FFF4E5", padding: 10, borderRadius: 8, borderWidth: 1, borderColor: "#F5C27A" },
  syncBannerError: { backgroundColor: "#FDECEC", borderColor: "#F09B95" },
  syncText: { fontSize: 12, fontWeight: "700", color: "#3D1700" },
  metricsRow: { flexDirection: "row", gap: 8 },
  metricCard: { flex: 1, backgroundColor: "#FFF", padding: 12, borderRadius: 10, alignItems: "center" },
  metricValue: { fontSize: 20, fontWeight: "900", color: "#3D1700" },
  metricLabel: { fontSize: 11, fontWeight: "700", color: "#5C4B40", marginTop: 2 },
  actionsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actionBtn: { flex: 1, minWidth: "45%", padding: 11, borderRadius: 10, alignItems: "center" },
  actionText: { color: "#FFF", fontWeight: "800", fontSize: 12 },
  stockBox: { backgroundColor: "#FFF", padding: 12, borderRadius: 10, gap: 4 },
  stockRow: { fontSize: 12, color: "#5C4B40" },
  sectionTitle: { fontSize: 14, fontWeight: "800", color: "#3D1700" },
  emptyBox: { backgroundColor: "#FFF", padding: 16, borderRadius: 10, alignItems: "center" },
  emptyText: { fontSize: 12, color: "#7C7067" },
  noteCard: { backgroundColor: "#FFF", padding: 12, borderRadius: 10, marginBottom: 8, gap: 4 },
  noteTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  storeName: { fontWeight: "800", color: "#3D1700", fontSize: 14 },
  redBadge: { backgroundColor: "#FDECEC", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  redBadgeText: { color: "#B42318", fontWeight: "800", fontSize: 11 },
  noteMeta: { fontSize: 12, color: "#B42318", fontWeight: "700" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", padding: 24 },
  profileSheet: { backgroundColor: "#FFF", borderRadius: 14, padding: 20, alignItems: "center", gap: 6 },
  profileName: { fontSize: 18, fontWeight: "800", color: "#3D1700" },
  profileRole: { fontSize: 12, fontWeight: "800", color: "#C87D20" },
  profileEmail: { fontSize: 12, color: "#5C4B40", marginBottom: 10 },
  logoutBtn: { width: "100%", backgroundColor: "#B42318", padding: 12, borderRadius: 10, alignItems: "center" },
  logoutText: { color: "#FFF", fontWeight: "800" },
});
