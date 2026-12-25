import React, { useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import {
  BlueHeader,
  OwnerBottomNav,
  SalesBottomNav,
  ScreenFrame,
  SheetBody,
} from "@/components/wireframe-shell";
import { SyncTag } from "@/components/sync-tag";
import { FontFamily, formatRupiah, formatShortTime, WireframeTheme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { calculateRemainingConsignment } from "@/services/domainRules";
import {
  fetchActiveSalesAccounts,
  fetchProducts,
  fetchSalesInventory,
  fetchStores,
  subscribeProducts,
  subscribeSalesInventory,
} from "@/services/inventoryService";
import {
  fetchNotes,
  fetchOwnerDashboardSummary,
  NoteWithItems,
  OwnerDashboardSummary,
  subscribeNotes,
} from "@/services/noteService";
import { fetchSettlements, subscribeSettlements } from "@/services/settlementService";
import { getSyncStatus, subscribeSyncStatus, syncAll, SyncStatusSnapshot } from "@/services/syncService";
import { Product, Profile, SalesInventory, Settlement, Store } from "@/types/domain";

const C = WireframeTheme.colors;

export default function DashboardScreen() {
  const { profile, user } = useAuth();
  const userId = user?.id;
  const isOwner = profile?.role === "owner";

  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<SalesInventory[]>([]);
  const [notes, setNotes] = useState<NoteWithItems[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [salesAccounts, setSalesAccounts] = useState<Profile[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [serverSummary, setServerSummary] = useState<OwnerDashboardSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>({
    pendingOutbox: 0,
    failedOutbox: 0,
    pendingMedia: 0,
  });
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async () => {
    if (!profile) return;
    setLoadError(null);
    try {
      const [prods, inv, nts, setts, stList, sync] = await Promise.all([
        fetchProducts(),
        fetchSalesInventory(isOwner ? undefined : profile.id),
        fetchNotes(),
        fetchSettlements(isOwner ? undefined : profile.id),
        fetchStores(),
        userId ? getSyncStatus(userId) : Promise.resolve({ pendingOutbox: 0, failedOutbox: 0, pendingMedia: 0 }),
      ]);
      setProducts(prods);
      setInventory(inv);
      setNotes(nts);
      setSettlements(setts);
      setStores(stList);
      setSyncStatus(sync);
      if (isOwner) {
        const [accounts, summary] = await Promise.all([
          fetchActiveSalesAccounts(),
          fetchOwnerDashboardSummary(),
        ]);
        setSalesAccounts(accounts);
        setServerSummary(summary);
      }
    } catch (err: any) {
      console.warn("Gagal memuat dashboard:", err);
      setLoadError(err?.message || "Gagal memuat data terbaru. Tarik ke bawah untuk coba lagi.");
    }
  }, [isOwner, profile, userId]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
      const unsubP = subscribeProducts((p) => setProducts([...p]));
      const unsubI = subscribeSalesInventory((i) => setInventory([...i]));
      const unsubN = subscribeNotes((n) => setNotes([...n]));
      const unsubS = subscribeSettlements((st) => setSettlements([...st]));
      const unsubSync = subscribeSyncStatus(setSyncStatus);
      return () => {
        unsubP();
        unsubI();
        unsubN();
        unsubS();
        unsubSync();
      };
    }, [loadAll])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (userId) await syncAll(userId, { retryFailed: true });
      await loadAll();
    } finally {
      setRefreshing(false);
    }
  }, [loadAll, userId]);

  const storeMap = useMemo(() => new Map(stores.map((st) => [st.id, st.name])), [stores]);

  const ownerStats = useMemo(() => {
    const totalSalesCarried = inventory.reduce((sum, i) => sum + i.goodQty, 0);
    const totalConsignmentBottles = notes
      .filter((n) => n.note.noteType === "CONSIGNMENT" && n.note.lifecycleStatus === "ACTIVE")
      .reduce(
        (sum, n) => sum + n.items.reduce((acc, it) => acc + calculateRemainingConsignment(it), 0),
        0
      );
    const totalConsignmentValue = notes
      .filter((n) => n.note.noteType === "CONSIGNMENT" && n.note.lifecycleStatus === "ACTIVE")
      .reduce(
        (sum, n) =>
          sum +
          n.items.reduce((acc, it) => acc + calculateRemainingConsignment(it) * it.storePriceSnapshot, 0),
        0
      );

    if (serverSummary) {
      const totalBottlesSold = (serverSummary.salesPerformance ?? []).reduce(
        (sum, p) => sum + (Number(p.bottles) || 0),
        0
      );
      return {
        totalWarehouse: Number(serverSummary.totalWarehouse) || 0,
        totalSalesCarried,
        totalConsignmentBottles,
        totalConsignmentValue,
        totalBottlesSold,
        activeBillingCount: Number(serverSummary.activeBillingCount) || 0,
        totalPendingSettlements: Number(serverSummary.totalPendingSettlements) || 0,
        activeSalesCount: Number(serverSummary.activeSalesCount) || 0,
        totalSalesValue: Number(serverSummary.totalSalesValue) || 0,
        salesPerformance: serverSummary.salesPerformance ?? [],
      };
    }

    const totalWarehouse = products.reduce((sum, p) => sum + p.warehouseStock, 0);
    const activeBillingNotes = notes.filter(
      (n) => n.note.noteType === "CONSIGNMENT" && n.note.lifecycleStatus === "ACTIVE"
    );
    const totalPendingSettlements = settlements.filter((st) => st.status === "PENDING").length;
    const activeSalesCount = salesAccounts.filter((a) => a.isActive).length;
    const totalBottlesSold = notes
      .filter((n) => n.note.lifecycleStatus !== "CANCELLED")
      .reduce((sum, n) => sum + n.items.reduce((acc, it) => acc + it.qtyPaid, 0), 0);
    const totalSalesValue = notes
      .filter((n) => n.note.lifecycleStatus !== "CANCELLED")
      .reduce(
        (sum, n) =>
          sum + n.items.reduce((sItem, it) => sItem + it.qtyPaid * it.storePriceSnapshot, 0),
        0
      );

    const salesPerformance = salesAccounts.map((acc) => {
      const ownNotes = notes.filter(
        (n) =>
          n.note.lifecycleStatus !== "CANCELLED" &&
          (n.note.creatorSalesId === acc.id || n.note.assignedSalesId === acc.id)
      );
      let bottles = 0;
      let revenue = 0;
      for (const n of ownNotes) {
        for (const it of n.items) {
          bottles += it.qtyPaid;
          revenue += it.qtyPaid * it.storePriceSnapshot;
        }
      }
      return { id: acc.id, fullName: acc.fullName, isActive: acc.isActive, bottles, revenue };
    });

    return {
      totalWarehouse,
      totalSalesCarried,
      totalConsignmentBottles,
      totalConsignmentValue,
      totalBottlesSold,
      activeBillingCount: activeBillingNotes.length,
      totalPendingSettlements,
      activeSalesCount,
      totalSalesValue,
      salesPerformance,
    };
  }, [inventory, notes, products, salesAccounts, serverSummary, settlements]);

  const salesStats = useMemo(() => {
    const goodStock = inventory.reduce((sum, i) => sum + i.goodQty, 0);
    const damagedStock = inventory.reduce((sum, i) => sum + i.damagedQty, 0);
    const activeRedNotes = notes.filter(
      (n) =>
        n.note.noteType === "CONSIGNMENT" &&
        n.note.lifecycleStatus === "ACTIVE" &&
        n.note.colorStatus === "RED"
    );
    const redValue = activeRedNotes.reduce(
      (sum, n) =>
        sum +
        n.items.reduce((acc, it) => acc + calculateRemainingConsignment(it) * it.storePriceSnapshot, 0),
      0
    );
    const whiteNotes = notes.filter(
      (n) => n.note.lifecycleStatus !== "CANCELLED" && n.note.colorStatus === "WHITE"
    );
    const paidBottles = whiteNotes.reduce(
      (sum, n) => sum + n.items.reduce((acc, it) => acc + it.qtyPaid, 0),
      0
    );
    const whiteValue = whiteNotes.reduce(
      (sum, n) =>
        sum + n.items.reduce((acc, it) => acc + it.qtyPaid * it.factoryPriceSnapshot, 0),
      0
    );

    return {
      goodStock,
      damagedStock,
      redCount: activeRedNotes.length,
      redValue,
      paidBottles,
      whiteValue,
      recentNotes: notes.slice(0, 6),
    };
  }, [inventory, notes]);

  const pendingSyncCount = syncStatus.pendingOutbox + syncStatus.pendingMedia;

  if (isOwner) {
    const totalCirculating =
      ownerStats.totalWarehouse + ownerStats.totalSalesCarried + ownerStats.totalConsignmentBottles;

    return (
      <ScreenFrame>
        <BlueHeader
          title="Ringkasan Owner"
          subtitle={`Kecap Mringin • ${profile?.fullName ?? "Owner"}`}
          actions={[
            { icon: "history", label: "Riwayat Aktivitas", onPress: () => router.push("/owner/products?tab=riwayat") },
            { icon: "settings", label: "Pengaturan", onPress: () => router.push("/settings") },
          ]}
        />
        <SheetBody>
          <FlatList
            data={ownerStats.salesPerformance}
            keyExtractor={(item) => item.id}
            contentContainerStyle={s.listContent}
            contentInsetAdjustmentBehavior="automatic"
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
            ListHeaderComponent={
              <View style={s.sectionStack}>
                {loadError ? (
                  <Pressable onPress={() => void onRefresh()} style={s.errorBanner}>
                    <AppIcon name="warning" size={16} color={C.error} />
                    <Text style={s.errorBannerText}>{loadError}</Text>
                  </Pressable>
                ) : null}

                {pendingSyncCount > 0 || syncStatus.failedOutbox > 0 ? (
                  <Pressable onPress={() => void onRefresh()} style={s.syncBanner}>
                    <AppIcon name="sync" size={16} color={C.onWarning} />
                    <Text style={s.syncBannerText}>
                      Antrean sinkronisasi • {pendingSyncCount} menunggu
                    </Text>
                    <Text style={s.syncActionText}>Sinkron</Text>
                  </Pressable>
                ) : null}

                {/* Hero Biru sesuai wireframes/owner/ringkasan_owner */}
                <View style={s.heroBlueCard}>
                  <Text style={s.heroLabel}>Penjualan Terbayar</Text>
                  <Text style={s.heroValue}>{formatRupiah(ownerStats.totalSalesValue)}</Text>
                  <Text style={s.heroSub}>{ownerStats.totalBottlesSold} botol terjual tercatat</Text>
                </View>

                <Text style={s.sectionTitle}>Perlu Tindakan</Text>

                <Pressable onPress={() => router.push("/owner/handover")} style={s.actionRowCard}>
                  <View style={[s.circleIcon, { backgroundColor: C.errorBg }]}>
                    <AppIcon name="warning" size={19} color={C.error} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.actionLabel}>Titipan Belum Laku</Text>
                    <Text style={[s.actionBigVal, { color: C.error }]}>
                      {formatRupiah(ownerStats.totalConsignmentValue)}
                    </Text>
                    <Text style={s.actionSub}>
                      {ownerStats.activeBillingCount} nota aktif • {ownerStats.activeSalesCount} sales aktif
                    </Text>
                  </View>
                  <AppIcon name="chevron-right" size={20} color={C.muted} />
                </Pressable>

                <Pressable onPress={() => router.push("/settlements")} style={s.actionRowCard}>
                  <View style={[s.circleIcon, { backgroundColor: C.warningBg }]}>
                    <AppIcon name="wallet" size={19} color={C.onWarning} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.actionLabel}>Setoran Menunggu Verifikasi</Text>
                    <Text style={s.actionBigVal}>{ownerStats.totalPendingSettlements} setoran</Text>
                    <Text style={s.actionSub}>Ketuk untuk verifikasi uang &amp; stok</Text>
                  </View>
                  <AppIcon name="chevron-right" size={20} color={C.muted} />
                </Pressable>

                {/* Ringkasan Stok 3 kolom sesuai wireframes/owner/ringkasan_owner */}
                <Pressable onPress={() => router.push("/owner/products")} style={s.stockSummaryCard}>
                  <View style={s.cardHeaderRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.primaryContainer }]}>
                      <AppIcon name="inventory" size={19} color={C.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.cardTitle}>Ringkasan Stok</Text>
                      <Text style={s.actionSub}>Total {totalCirculating} botol beredar</Text>
                    </View>
                  </View>
                  <View style={s.threeColRow}>
                    <View style={s.miniStatBox}>
                      <Text style={s.miniStatLabel}>Gudang</Text>
                      <Text style={s.miniStatVal}>{ownerStats.totalWarehouse}</Text>
                    </View>
                    <View style={s.miniStatBox}>
                      <Text style={s.miniStatLabel}>Sales</Text>
                      <Text style={s.miniStatVal}>{ownerStats.totalSalesCarried}</Text>
                    </View>
                    <View style={s.miniStatBox}>
                      <Text style={s.miniStatLabel}>Titipan</Text>
                      <Text style={s.miniStatVal}>{ownerStats.totalConsignmentBottles}</Text>
                    </View>
                  </View>
                </Pressable>

                <View style={s.rowBetween}>
                  <Text style={s.sectionTitle}>Penjualan per Sales</Text>
                  <Pressable onPress={() => router.push("/owner/accounts")}>
                    <Text style={s.linkText}>Kelola Akun</Text>
                  </Pressable>
                </View>
              </View>
            }
            renderItem={({ item, index }) => (
              <Pressable onPress={() => router.push("/owner/accounts")} style={s.salesRowCard}>
                <View
                  style={[
                    s.circleIcon,
                    { backgroundColor: index % 2 === 0 ? C.primaryContainer : C.warningBg },
                  ]}
                >
                  <AppIcon
                    name="person"
                    size={19}
                    color={index % 2 === 0 ? C.primary : C.onWarning}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>{item.fullName}</Text>
                  <Text style={s.actionSub}>
                    {item.bottles} botol terjual • {item.isActive ? "Aktif" : "Nonaktif"}
                  </Text>
                </View>
                <Text style={s.priceRight}>{formatRupiah(item.revenue)}</Text>
              </Pressable>
            )}
            ListEmptyComponent={
              <View style={s.emptyBox}>
                <Text style={s.emptyText}>Belum ada akun sales terdaftar.</Text>
              </View>
            }
          />
        </SheetBody>
        <OwnerBottomNav active="ringkasan" />
      </ScreenFrame>
    );
  }

  // BERANDA SALES sesuai wireframes/Sales/beranda_sales_modern
  return (
    <ScreenFrame>
      <BlueHeader
        title={`Halo, ${profile?.fullName ?? "Sales"}`}
        subtitle="Sales Lapangan • Nota Sales Mringin"
        actions={[
          { icon: "inventory", label: "Pickup Barang", onPress: () => router.push("/sales/pickup") },
          { icon: "settings", label: "Pengaturan", onPress: () => router.push("/settings") },
        ]}
      />
      <SheetBody>
        <FlatList
          data={salesStats.recentNotes}
          keyExtractor={(item) => item.note.id}
          contentContainerStyle={s.listContent}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
          ListHeaderComponent={
            <View style={s.sectionStack}>
              {loadError ? (
                <Pressable onPress={() => void onRefresh()} style={s.errorBanner}>
                  <AppIcon name="warning" size={16} color={C.error} />
                  <Text style={s.errorBannerText}>{loadError}</Text>
                </Pressable>
              ) : null}

              {pendingSyncCount > 0 || syncStatus.failedOutbox > 0 ? (
                <Pressable onPress={() => void onRefresh()} style={s.syncBanner}>
                  <AppIcon name="sync" size={16} color={C.onWarning} />
                  <Text style={s.syncBannerText}>
                    Belum terkirim: {pendingSyncCount} menunggu, {syncStatus.failedOutbox} gagal
                  </Text>
                  <Text style={s.syncActionText}>Sinkron</Text>
                </Pressable>
              ) : null}

              {/* Kartu Hero Biru Stok Bawaan */}
              <Pressable onPress={() => router.push("/sales/pickup")} style={s.heroBlueCard}>
                <View style={s.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.heroLabel}>Stok Bawaan</Text>
                    <Text style={s.heroValue}>{salesStats.goodStock} botol</Text>
                    <Text style={s.heroSub}>
                      Rusak dibawa: {salesStats.damagedStock} botol • Ketuk untuk Pickup
                    </Text>
                  </View>
                  <View style={s.heroBottleTile}>
                    <AppIcon name="bottle" size={28} color={C.primary} />
                  </View>
                </View>
              </Pressable>

              {/* 2 Kartu Aksi Cepat: Catat Jual & Pickup/Kembali */}
              <View style={s.twoColGrid}>
                <Pressable onPress={() => router.push("/notes?filter=RED")} style={s.quickActionCard}>
                  <View style={[s.bigCircleIcon, { backgroundColor: C.successBg }]}>
                    <AppIcon name="receipt" size={22} color={C.success} />
                  </View>
                  <Text style={s.quickActionTitle}>Catat Jual</Text>
                </Pressable>

                <Pressable onPress={() => router.push("/sales/pickup")} style={s.quickActionCard}>
                  <View style={[s.bigCircleIcon, { backgroundColor: C.warningBg }]}>
                    <AppIcon name="truck" size={22} color={C.onWarning} />
                  </View>
                  <Text style={s.quickActionTitle}>Pickup / Kembali</Text>
                </Pressable>
              </View>

              {/* 2 Kartu Ringkasan: Setoran & Nota Merah */}
              <View style={s.twoColGrid}>
                <Pressable onPress={() => router.push("/settlements")} style={s.summaryTileCard}>
                  <View style={s.rowBetween}>
                    <View style={[s.smallCircleIcon, { backgroundColor: C.primaryContainer }]}>
                      <AppIcon name="wallet" size={16} color={C.primary} />
                    </View>
                    <Text style={s.summaryTileTag}>Setoran</Text>
                  </View>
                  <Text style={s.summaryTileVal}>{formatRupiah(salesStats.whiteValue)}</Text>
                  <Text style={s.actionSub}>{salesStats.paidBottles} botol laku</Text>
                </Pressable>

                <Pressable onPress={() => router.push("/notes?filter=RED")} style={s.summaryTileCard}>
                  <View style={s.rowBetween}>
                    <View style={[s.smallCircleIcon, { backgroundColor: C.errorBg }]}>
                      <AppIcon name="receipt" size={16} color={C.error} />
                    </View>
                    <Text style={[s.summaryTileTag, { color: C.error }]}>Nota Merah</Text>
                  </View>
                  <Text style={s.summaryTileVal}>{salesStats.redCount} nota</Text>
                  <Text style={[s.actionSub, { color: C.error }]}>
                    Titipan {formatRupiah(salesStats.redValue)}
                  </Text>
                </Pressable>
              </View>

              <View style={s.rowBetween}>
                <Text style={s.sectionTitle}>Distribusi Terakhir</Text>
                <Pressable onPress={() => router.push("/notes")}>
                  <Text style={s.linkText}>Lihat semua</Text>
                </Pressable>
              </View>
            </View>
          }
          renderItem={({ item }) => {
            const totalInitial = item.items.reduce((sum, it) => sum + it.qtyInitial, 0);
            const totalRemaining = item.items.reduce((sum, it) => sum + calculateRemainingConsignment(it), 0);
            const isRed = item.note.colorStatus === "RED";
            const isCancelled = item.note.lifecycleStatus === "CANCELLED";
            return (
              <Pressable
                onPress={() => router.push({ pathname: "/notes/[id]", params: { id: item.note.id } })}
                style={s.salesRowCard}
              >
                <View
                  style={[
                    s.circleIcon,
                    isRed ? { backgroundColor: C.primaryContainer } : { backgroundColor: C.successBg },
                  ]}
                >
                  <AppIcon name="store" size={18} color={isRed ? C.primary : C.success} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.cardTitle, isCancelled && s.strikeText]}>
                    {storeMap.get(item.note.storeId) ?? "Toko"}
                  </Text>
                  <Text style={s.actionSub}>
                    {formatShortTime(item.note.createdAt)} • {totalInitial} botol
                    {item.note.noteType === "CONSIGNMENT" && totalRemaining > 0 && !isCancelled ? (
                      <Text style={{ color: C.error, fontFamily: FontFamily.bodyBold }}> • sisa {totalRemaining}</Text>
                    ) : null}
                  </Text>
                  <SyncTag state={item.note.syncState} />
                </View>
                <View
                  style={[
                    s.pillBadge,
                    isCancelled
                      ? { backgroundColor: C.outline }
                      : isRed
                        ? { backgroundColor: C.error }
                        : { backgroundColor: C.card, borderWidth: 1, borderColor: C.onSurface },
                  ]}
                >
                  <Text
                    style={[
                      s.pillBadgeText,
                      isCancelled
                        ? { color: C.muted }
                        : isRed
                          ? { color: C.onPrimary }
                          : { color: C.onSurface },
                    ]}
                  >
                    {isCancelled ? "Batal" : isRed ? "Nota Merah" : "Nota Putih"}
                  </Text>
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>Belum ada catatan distribusi. Tekan tombol + Distribusi di bawah.</Text>
            </View>
          }
        />
      </SheetBody>
      <SalesBottomNav active="beranda" />
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  listContent: {
    padding: 16,
    paddingBottom: 28,
    gap: 10,
  },
  sectionStack: {
    gap: 12,
    marginBottom: 4,
  },
  syncBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.warningBg,
    borderRadius: 9999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  syncBannerText: {
    flex: 1,
    color: C.onWarning,
    fontSize: 12,
    fontFamily: FontFamily.bodyMedium,
  },
  syncActionText: {
    color: C.primary,
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.errorBg,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorBannerText: {
    flex: 1,
    color: C.error,
    fontSize: 12,
    fontFamily: FontFamily.bodySemiBold,
  },
  heroBlueCard: {
    backgroundColor: C.primary,
    borderRadius: 20,
    padding: 18,
    gap: 4,
  },
  heroLabel: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontFamily: FontFamily.bodyMedium,
  },
  heroValue: {
    color: C.onPrimary,
    fontSize: 28,
    fontFamily: FontFamily.headingExtraBold,
    fontVariant: ["tabular-nums"],
  },
  heroSub: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    marginTop: 2,
  },
  heroBottleTile: {
    width: 60,
    height: 60,
    borderRadius: 16,
    backgroundColor: C.primaryContainer,
    justifyContent: "center",
    alignItems: "center",
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  linkText: {
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  actionRowCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  circleIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: "center",
    alignItems: "center",
  },
  bigCircleIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    justifyContent: "center",
    alignItems: "center",
  },
  smallCircleIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
  },
  actionLabel: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  actionBigVal: {
    fontSize: 16,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
    marginTop: 1,
  },
  actionSub: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 2,
  },
  stockSummaryCard: {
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
    gap: 12,
  },
  threeColRow: {
    flexDirection: "row",
    gap: 8,
  },
  miniStatBox: {
    flex: 1,
    backgroundColor: C.surface,
    borderRadius: 12,
    padding: 10,
    gap: 2,
  },
  miniStatLabel: {
    fontSize: 11,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  miniStatVal: {
    fontSize: 16,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  twoColGrid: {
    flexDirection: "row",
    gap: 10,
  },
  quickActionCard: {
    flex: 1,
    backgroundColor: C.card,
    borderRadius: 18,
    paddingVertical: 16,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: C.outline,
    alignItems: "center",
    gap: 8,
  },
  quickActionTitle: {
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  summaryTileCard: {
    flex: 1,
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 6,
  },
  summaryTileTag: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.muted,
  },
  summaryTileVal: {
    fontSize: 18,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
    marginTop: 2,
  },
  salesRowCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  cardTitle: {
    fontSize: 15,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  priceRight: {
    fontSize: 14,
    fontFamily: FontFamily.headingExtraBold,
    color: C.primary,
    fontVariant: ["tabular-nums"],
  },
  pillBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  pillBadgeText: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
  },
  strikeText: {
    textDecorationLine: "line-through",
    color: C.muted,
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
