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
import { notifyLowStockIfNeeded } from "@/lib/notificationService";
import { calculateRemainingConsignment } from "@/services/domainRules";
import {
  fetchActiveSalesAccounts,
  fetchProducts,
  fetchSalesInventory,
  fetchStores,
  getCachedProducts,
  getCachedSalesAccounts,
  getCachedSalesInventory,
  getCachedStores,
  subscribeProducts,
  subscribeSalesInventory,
} from "@/services/inventoryService";
import {
  fetchNotes,
  fetchOwnerDashboardSummary,
  getCachedNotes,
  getCachedOwnerDashboardSummary,
  NoteWithItems,
  OwnerDashboardSummary,
  subscribeNotes,
} from "@/services/noteService";
import {
  fetchSettlements,
  fetchUnsettledPayments,
  getCachedSettlements,
  subscribeSettlements,
} from "@/services/settlementService";
import { getSyncStatus, subscribeSyncStatus, syncAll, SyncStatusSnapshot } from "@/services/syncService";
import { NotePayment, Product, Profile, SalesInventory, Settlement, Store } from "@/types/domain";

const C = WireframeTheme.colors;
const DAY_LABELS_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"] as const;

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildLast7DaysChart(
  serverDaily: { date: string; bottles: number }[] | undefined,
  notes: NoteWithItems[]
): { date: string; label: string; bottles: number }[] {
  const today = new Date();
  const serverMap = new Map<string, number>();
  if (serverDaily && serverDaily.length > 0) {
    for (const row of serverDaily) {
      serverMap.set(row.date, Number(row.bottles) || 0);
    }
  } else {
    for (const entry of notes) {
      if (entry.note.lifecycleStatus === "CANCELLED") continue;
      const paid = entry.items.reduce((acc, it) => acc + it.qtyPaid, 0);
      if (paid <= 0) continue;
      const dt = new Date(entry.note.createdAt);
      if (Number.isNaN(dt.getTime())) continue;
      const key = toLocalDateKey(dt);
      serverMap.set(key, (serverMap.get(key) ?? 0) + paid);
    }
  }

  const result: { date: string; label: string; bottles: number }[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = toLocalDateKey(dt);
    result.push({
      date: key,
      label: DAY_LABELS_ID[dt.getDay()],
      bottles: serverMap.get(key) ?? 0,
    });
  }
  return result;
}

export default function DashboardScreen() {
  const { profile, user } = useAuth();
  const userId = user?.id;
  const isOwner = profile?.role === "owner";

  const [products, setProducts] = useState<Product[]>(() => getCachedProducts());
  const [inventory, setInventory] = useState<SalesInventory[]>(() => getCachedSalesInventory());
  const [notes, setNotes] = useState<NoteWithItems[]>(() => getCachedNotes());
  const [settlements, setSettlements] = useState<Settlement[]>(() => getCachedSettlements());
  const [salesAccounts, setSalesAccounts] = useState<Profile[]>(() => getCachedSalesAccounts());
  const [stores, setStores] = useState<Store[]>(() => getCachedStores());
  const [unsettledPayments, setUnsettledPayments] = useState<NotePayment[]>([]);
  const [serverSummary, setServerSummary] = useState<OwnerDashboardSummary | null>(() =>
    getCachedOwnerDashboardSummary()
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>({
    pendingOutbox: 0,
    failedOutbox: 0,
    pendingMedia: 0,
  });
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async (force = false) => {
    if (!profile) return;
    setLoadError(null);
    try {
      const [prods, inv, nts, setts, stList, sync] = await Promise.all([
        fetchProducts({ force }),
        fetchSalesInventory(isOwner ? undefined : profile.id, { force }),
        fetchNotes({ force }),
        fetchSettlements(isOwner ? undefined : profile.id, { force }),
        fetchStores({ force }),
        userId ? getSyncStatus(userId) : Promise.resolve({ pendingOutbox: 0, failedOutbox: 0, pendingMedia: 0 }),
      ]);
      setProducts(prods);
      setInventory(inv);
      setNotes(nts);
      setSettlements(setts);
      setStores(stList);
      setSyncStatus(sync);

      // Cek stok rendah otomatis untuk Owner (stok gudang <= 15) & Sales (stok bawaan <= 5)
      if (isOwner) {
        void notifyLowStockIfNeeded({
          role: "owner",
          items: prods.map((p) => ({ name: p.name, qty: p.warehouseStock })),
        });
      } else {
        const prodNameMap = new Map(prods.map((p) => [p.id, p.name]));
        const salesStockItems = inv.map((item) => ({
          name: prodNameMap.get(item.productId) ?? "Kecap",
          qty: item.goodQty,
        }));
        if (salesStockItems.length > 0) {
          void notifyLowStockIfNeeded({
            role: "sales",
            items: salesStockItems,
          });
        }
      }
      if (isOwner) {
        const [accounts, summary, unsettled] = await Promise.all([
          fetchActiveSalesAccounts({ force }),
          fetchOwnerDashboardSummary({ force }),
          fetchUnsettledPayments().catch(() => [] as NotePayment[]),
        ]);
        setSalesAccounts(accounts);
        setServerSummary(summary);
        setUnsettledPayments(unsettled);
      } else {
        const unsettled = await fetchUnsettledPayments(profile.id).catch(() => [] as NotePayment[]);
        setUnsettledPayments(unsettled);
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
      await loadAll(true);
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

    const fallbackUnsettledCash = unsettledPayments.reduce((sum, p) => sum + p.factoryAmount, 0);
    const fallbackUnsettledSalesCount = new Set(unsettledPayments.map((p) => p.receivedBy)).size;
    const dailySales7d = buildLast7DaysChart(serverSummary?.dailySales7d, notes);
    const total7dBottles = dailySales7d.reduce((sum, d) => sum + d.bottles, 0);
    const max7dBottles = dailySales7d.reduce((max, d) => Math.max(max, d.bottles), 0);

    if (serverSummary) {
      const totalBottlesSold = (serverSummary.salesPerformance ?? []).reduce(
        (sum, p) => sum + (Number(p.bottles) || 0),
        0
      );
      return {
        totalWarehouse: Number(serverSummary.totalWarehouse) || 0,
        totalSalesCarried,
        totalConsignmentBottles,
        unsettledCash:
          serverSummary.unsettledCash != null
            ? Number(serverSummary.unsettledCash)
            : fallbackUnsettledCash,
        unsettledSalesCount:
          serverSummary.unsettledSalesCount != null
            ? Number(serverSummary.unsettledSalesCount)
            : fallbackUnsettledSalesCount,
        dailySales7d,
        total7dBottles,
        max7dBottles,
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
      unsettledCash: fallbackUnsettledCash,
      unsettledSalesCount: fallbackUnsettledSalesCount,
      dailySales7d,
      total7dBottles,
      max7dBottles,
      totalBottlesSold,
      activeBillingCount: activeBillingNotes.length,
      totalPendingSettlements,
      activeSalesCount,
      totalSalesValue,
      salesPerformance,
    };
  }, [inventory, notes, products, salesAccounts, serverSummary, settlements, unsettledPayments]);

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
    const unsettledCash = unsettledPayments.reduce((sum, p) => sum + p.factoryAmount, 0);

    return {
      goodStock,
      damagedStock,
      redCount: activeRedNotes.length,
      redValue,
      paidBottles,
      whiteValue,
      unsettledCash,
      recentNotes: notes.slice(0, 6),
    };
  }, [inventory, notes, unsettledPayments]);

  const lowStockProducts = useMemo(
    () =>
      products
        .filter((p) => p.warehouseStock <= 10)
        .sort((a, b) => a.warehouseStock - b.warehouseStock),
    [products]
  );
  const outOfStockCount = useMemo(
    () => lowStockProducts.filter((p) => p.warehouseStock === 0).length,
    [lowStockProducts]
  );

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
            { icon: "history", label: "Riwayat Aktivitas", onPress: () => router.push("/owner/history") },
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

                {lowStockProducts.length > 0 ? (
                  <Pressable
                    onPress={() => router.push("/owner/products")}
                    style={outOfStockCount > 0 ? s.errorBanner : s.syncBanner}
                  >
                    <AppIcon
                      name="warning"
                      size={16}
                      color={outOfStockCount > 0 ? C.error : C.onWarning}
                    />
                    <Text style={outOfStockCount > 0 ? s.errorBannerText : s.syncBannerText} numberOfLines={2}>
                      {outOfStockCount > 0
                        ? `Stok gudang habis (${outOfStockCount} produk kosong${
                            lowStockProducts.length > outOfStockCount
                              ? `, ${lowStockProducts.length - outOfStockCount} menipis`
                              : ""
                          })`
                        : `Stok hampir habis: ${lowStockProducts
                            .slice(0, 2)
                            .map((p) => `${p.name} (${p.warehouseStock})`)
                            .join(", ")}${lowStockProducts.length > 2 ? ` +${lowStockProducts.length - 2}` : ""}`}
                    </Text>
                    <Text style={s.syncActionText}>Cek Stok</Text>
                  </Pressable>
                ) : null}

                {/* Hero Biru sesuai wireframes/owner/ringkasan_owner */}
                <View style={s.heroBlueCard}>
                  <Text style={s.heroLabel}>Penjualan Terbayar</Text>
                  <Text style={s.heroValue}>{formatRupiah(ownerStats.totalSalesValue)}</Text>
                  <Text style={s.heroSub}>{ownerStats.totalBottlesSold} botol terjual tercatat</Text>
                </View>

                <Text style={s.sectionTitle}>Perlu Tindakan</Text>

                {/* Kartu Terpadu Setoran (2 kolom kiri-kanan) */}
                <Pressable onPress={() => router.push("/settlements")} style={s.combinedActionCard}>
                  <View style={s.combinedHeader}>
                    <View style={[s.smallCircleIcon, { backgroundColor: C.warningBg }]}>
                      <AppIcon name="wallet" size={16} color={C.onWarning} />
                    </View>
                    <Text style={s.combinedHeaderTitle} numberOfLines={1}>
                      Ringkasan Setoran &amp; Verifikasi
                    </Text>
                    <AppIcon name="chevron-right" size={20} color={C.muted} />
                  </View>

                  <View style={s.combinedDividerH} />

                  <View style={s.combinedColumns}>
                    <View style={s.combinedColLeft}>
                      <Text
                        style={[s.combinedBigVal, { color: C.error }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {formatRupiah(ownerStats.unsettledCash)}
                      </Text>
                      <View style={s.combinedLabelRow}>
                        <AppIcon name="warning" size={13} color={C.error} />
                        <Text style={s.actionLabel} numberOfLines={1}>
                          Uang Belum Disetor
                        </Text>
                      </View>
                      <View style={[s.combinedBadge, { backgroundColor: C.errorBg }]}>
                        <Text style={[s.combinedBadgeText, { color: C.error }]} numberOfLines={1}>
                          {ownerStats.unsettledSalesCount > 0
                            ? `${ownerStats.unsettledSalesCount} sales aktif`
                            : "Sudah disetor"}
                        </Text>
                      </View>
                    </View>

                    <View style={s.combinedDividerV} />

                    <View style={s.combinedColRight}>
                      <Text
                        style={s.combinedBigVal}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {ownerStats.totalPendingSettlements} setoran
                      </Text>
                      <View style={s.combinedLabelRow}>
                        <AppIcon name="wallet" size={13} color={C.onWarning} />
                        <Text style={s.actionLabel} numberOfLines={1}>
                          Menunggu Verifikasi
                        </Text>
                      </View>
                      <View style={[s.combinedBadge, { backgroundColor: C.warningBg }]}>
                        <Text style={[s.combinedBadgeText, { color: C.onWarning }]} numberOfLines={1}>
                          Verifikasi sekarang
                        </Text>
                      </View>
                    </View>
                  </View>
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

                {/* Grafik Batang: Botol Terjual 7 Hari Terakhir sesuai wireframes/owner/ringkasan_owner */}
                <View style={s.chartCard}>
                  <View style={s.cardHeaderRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.primaryContainer }]}>
                      <AppIcon name="bar-chart" size={19} color={C.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.cardTitle}>Botol Terjual 7 Hari Terakhir</Text>
                      <Text style={s.actionSub}>
                        Total {ownerStats.total7dBottles} botol minggu ini
                      </Text>
                    </View>
                  </View>

                  <View style={s.chartBarsRow}>
                    {ownerStats.dailySales7d.map((day) => {
                      const isPeak = ownerStats.max7dBottles > 0 && day.bottles === ownerStats.max7dBottles;
                      const ratio =
                        ownerStats.max7dBottles > 0 ? day.bottles / ownerStats.max7dBottles : 0;
                      const barHeight = day.bottles > 0 ? Math.max(14, Math.round(ratio * 84)) : 6;
                      const barColor =
                        day.bottles === 0
                          ? C.primaryContainer
                          : isPeak
                            ? C.primary
                            : `rgba(61, 79, 181, ${(0.32 + ratio * 0.4).toFixed(2)})`;

                      return (
                        <View key={day.date} style={s.chartCol}>
                          <Text style={[s.chartVal, isPeak && s.chartValPeak]}>{day.bottles}</Text>
                          <View style={s.chartTrack}>
                            <View
                              style={[
                                s.chartBar,
                                { height: barHeight, backgroundColor: barColor },
                              ]}
                            />
                          </View>
                          <Text style={[s.chartDay, isPeak && s.chartDayPeak]}>{day.label}</Text>
                        </View>
                      );
                    })}
                  </View>
                </View>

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

              {salesStats.goodStock <= 5 ? (
                <Pressable
                  onPress={() => router.push("/sales/pickup")}
                  style={s.syncBanner}
                >
                  <AppIcon name="warning" size={16} color={C.onWarning} />
                  <Text style={s.syncBannerText}>
                    {salesStats.goodStock === 0
                      ? "Stok bawaan habis (0 botol). Segera pickup dari gudang."
                      : `Stok bawaan hampir habis (${salesStats.goodStock} botol tersisa).`}
                  </Text>
                  <Text style={s.syncActionText}>Pickup</Text>
                </Pressable>
              ) : null}

              {salesStats.unsettledCash > 0 ? (
                <Pressable onPress={() => router.push("/settlements")} style={s.infoBanner}>
                  <AppIcon name="wallet" size={16} color={C.primary} />
                  <Text style={s.infoBannerText}>
                    Setoran belum dikirim: {formatRupiah(salesStats.unsettledCash)}
                  </Text>
                  <Text style={s.syncActionText}>Setor</Text>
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
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.primaryContainer,
    borderRadius: 9999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  infoBannerText: {
    flex: 1,
    color: C.primary,
    fontSize: 12,
    fontFamily: FontFamily.bodyMedium,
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
  combinedActionCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 12,
  },
  combinedHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  combinedHeaderTitle: {
    flex: 1,
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  combinedDividerH: {
    height: 1,
    backgroundColor: C.divider,
  },
  combinedColumns: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  combinedColLeft: {
    flex: 1,
    paddingRight: 10,
    gap: 4,
  },
  combinedColRight: {
    flex: 1,
    paddingLeft: 12,
    gap: 4,
  },
  combinedDividerV: {
    width: 1,
    backgroundColor: C.divider,
    marginVertical: 2,
  },
  combinedBigVal: {
    fontSize: 18,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  combinedLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  combinedBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9999,
    marginTop: 4,
  },
  combinedBadgeText: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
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
  chartCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 14,
  },
  chartBarsRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingTop: 6,
    gap: 4,
  },
  chartCol: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },
  chartTrack: {
    height: 88,
    width: "100%",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  chartBar: {
    width: 24,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
  },
  chartVal: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    fontVariant: ["tabular-nums"],
  },
  chartValPeak: {
    fontFamily: FontFamily.bodySemiBold,
    color: C.primary,
  },
  chartDay: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  chartDayPeak: {
    fontFamily: FontFamily.bodySemiBold,
    color: C.primary,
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
