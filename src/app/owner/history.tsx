import React, { useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppIcon, AppIconName } from "@/components/app-icon";
import { BlueHeader, OwnerBottomNav, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, formatRupiah, formatShortDate, formatShortTime, WireframeTheme } from "@/constants/theme";
import {
  fetchActiveSalesAccounts,
  fetchProducts,
  fetchStockMovements,
  fetchStores,
  getCachedProducts,
  getCachedSalesAccounts,
  getCachedStockMovements,
  getCachedStores,
} from "@/services/inventoryService";
import { fetchNotes, getCachedNotes, NoteWithItems } from "@/services/noteService";
import { fetchSettlements, getCachedSettlements } from "@/services/settlementService";
import { Product, Profile, Settlement, StockMovement, Store } from "@/types/domain";

const C = WireframeTheme.colors;

type ActivityCategory = "ALL" | "SETTLEMENT" | "STOCK" | "NOTE";

interface ActivityEntry {
  id: string;
  category: Exclude<ActivityCategory, "ALL">;
  title: string;
  subtitle: string;
  rightText: string;
  icon: AppIconName;
  iconBg: string;
  iconFg: string;
  rightColor: string;
  createdAt: string;
  targetRoute?: { pathname: "/notes/[id]" | "/settlements/[id]"; params: { id: string } };
}

export default function OwnerHistoryScreen() {
  const [filter, setFilter] = useState<ActivityCategory>("ALL");
  const [refreshing, setRefreshing] = useState(false);

  const [movements, setMovements] = useState<StockMovement[]>(() => getCachedStockMovements());
  const [settlements, setSettlements] = useState<Settlement[]>(() => getCachedSettlements());
  const [notes, setNotes] = useState<NoteWithItems[]>(() => getCachedNotes());
  const [products, setProducts] = useState<Product[]>(() => getCachedProducts());
  const [salesAccounts, setSalesAccounts] = useState<Profile[]>(() => getCachedSalesAccounts());
  const [stores, setStores] = useState<Store[]>(() => getCachedStores());

  const loadAll = useCallback(async (force = false) => {
    try {
      const [movs, setts, nts, prods, accounts, stList] = await Promise.all([
        fetchStockMovements({ limit: 150, force }),
        fetchSettlements(undefined, { force }),
        fetchNotes({ limit: 100, force }),
        fetchProducts({ force }),
        fetchActiveSalesAccounts({ force }),
        fetchStores({ force }),
      ]);
      setMovements(movs);
      setSettlements(setts);
      setNotes(nts);
      setProducts(prods);
      setSalesAccounts(accounts);
      setStores(stList);
    } catch (err: any) {
      console.warn("Gagal memuat riwayat aktivitas:", err?.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadAll(true);
    } finally {
      setRefreshing(false);
    }
  };

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const salesMap = useMemo(() => new Map(salesAccounts.map((a) => [a.id, a.fullName])), [salesAccounts]);
  const storeMap = useMemo(() => new Map(stores.map((s) => [s.id, s.name])), [stores]);

  const activities = useMemo(() => {
    const entries: ActivityEntry[] = [];

    for (const st of settlements) {
      const salesName = salesMap.get(st.salesId) ?? "Sales";
      const timeLabel = `${formatShortDate(st.createdAt)}, ${formatShortTime(st.createdAt)}`;
      if (st.status === "CONFIRMED") {
        entries.push({
          id: `st-${st.id}`,
          category: "SETTLEMENT",
          title: "Setoran Diverifikasi",
          subtitle: `${salesName} • ${timeLabel}`,
          rightText: formatRupiah(st.submittedCash),
          icon: "check",
          iconBg: C.successBg,
          iconFg: C.success,
          rightColor: C.success,
          createdAt: st.createdAt,
          targetRoute: { pathname: "/settlements/[id]", params: { id: st.id } },
        });
      } else if (st.status === "DISCREPANCY") {
        const diff = st.submittedCash - st.expectedCash;
        entries.push({
          id: `st-${st.id}`,
          category: "SETTLEMENT",
          title: "Selisih Setoran Dicatat",
          subtitle: `${salesName} • ${timeLabel}${st.discrepancyNote ? ` • ${st.discrepancyNote}` : ""}`,
          rightText: diff === 0 ? formatRupiah(st.submittedCash) : `${diff < 0 ? "-" : "+"}${formatRupiah(Math.abs(diff))}`,
          icon: "warning",
          iconBg: C.errorBg,
          iconFg: C.error,
          rightColor: C.error,
          createdAt: st.createdAt,
          targetRoute: { pathname: "/settlements/[id]", params: { id: st.id } },
        });
      } else {
        entries.push({
          id: `st-${st.id}`,
          category: "SETTLEMENT",
          title: "Setoran Dikirim",
          subtitle: `${salesName} • ${timeLabel} • Menunggu verifikasi`,
          rightText: formatRupiah(st.submittedCash),
          icon: "wallet",
          iconBg: C.warningBg,
          iconFg: C.onWarning,
          rightColor: C.onWarning,
          createdAt: st.createdAt,
          targetRoute: { pathname: "/settlements/[id]", params: { id: st.id } },
        });
      }
    }

    for (const mov of movements) {
      const salesName = mov.salesId ? salesMap.get(mov.salesId) ?? "Sales" : "Gudang";
      const prodName = productMap.get(mov.productId)?.name ?? "Produk";
      const timeLabel = `${formatShortDate(mov.createdAt)}, ${formatShortTime(mov.createdAt)}`;

      let title = "Aktivitas Stok";
      let icon: AppIconName = "inventory";
      let iconBg: string = C.primaryContainer;
      let iconFg: string = C.primary;
      let rightText = `${mov.qty} btl`;

      if (mov.movementType === "WAREHOUSE_TO_SALES") {
        title = "Serah Stok ke Sales";
        icon = "truck";
      } else if (mov.movementType === "WAREHOUSE_RESTOCK") {
        const isAdd = mov.qty >= 0;
        title = isAdd ? "Tambah Stok Gudang" : "Penyesuaian Stok Gudang";
        icon = "inventory";
        iconBg = isAdd ? C.successBg : C.warningBg;
        iconFg = isAdd ? C.success : C.onWarning;
        rightText = `${isAdd ? "+" : ""}${mov.qty} btl`;
      } else if (mov.movementType === "SALES_PICKUP") {
        title = "Sales Ambil Barang";
        icon = "truck";
      } else if (mov.movementType === "SALES_RETURN_WAREHOUSE") {
        title = "Kembalikan ke Gudang";
        icon = "inventory";
        iconBg = C.successBg;
        iconFg = C.success;
        rightText = `+${mov.qty} btl`;
      } else if (mov.movementType === "RETURN_DAMAGED") {
        title = "Barang Rusak / Retur";
        icon = "warning";
        iconBg = C.errorBg;
        iconFg = C.error;
      } else {
        continue;
      }

      entries.push({
        id: `mov-${mov.id}`,
        category: "STOCK",
        title: mov.cancelledAt ? `${title} (Batal)` : title,
        subtitle: `${salesName} • ${prodName} • ${timeLabel}`,
        rightText: mov.cancelledAt ? "Batal" : rightText,
        icon,
        iconBg: mov.cancelledAt ? C.outline : iconBg,
        iconFg: mov.cancelledAt ? C.muted : iconFg,
        rightColor: mov.cancelledAt ? C.muted : C.primary,
        createdAt: mov.createdAt,
      });
    }

    // Tampilkan produk baru yang ditambahkan Owner (termasuk dari Referensi Produk Kecap)
    for (const prod of products) {
      if (!prod.createdAt) continue;
      const timeLabel = `${formatShortDate(prod.createdAt)}, ${formatShortTime(prod.createdAt)}`;
      entries.push({
        id: `prod-${prod.id}`,
        category: "STOCK",
        title: "Produk Baru Ditambahkan",
        subtitle: `${prod.name} (${prod.sizeMl} ml • ${prod.variant}) • ${timeLabel}`,
        rightText: formatRupiah(prod.storePrice),
        icon: "bottle",
        iconBg: C.primaryContainer,
        iconFg: C.primary,
        rightColor: C.primary,
        createdAt: prod.createdAt,
      });
    }

    for (const { note, items } of notes) {
      const storeName = storeMap.get(note.storeId) ?? "Toko";
      const salesName = salesMap.get(note.creatorSalesId) ?? "Sales";
      const totalValue = items.reduce((sum, it) => sum + it.qtyInitial * it.storePriceSnapshot, 0);
      const timeLabel = formatShortDate(note.createdAt);

      const isCancelled = note.lifecycleStatus === "CANCELLED";
      const isCompleted = note.lifecycleStatus === "COMPLETED";

      entries.push({
        id: `note-${note.id}`,
        category: "NOTE",
        title: isCancelled
          ? "Nota Dibatalkan"
          : isCompleted
            ? "Nota Lunas"
            : note.colorStatus === "RED"
              ? "Nota Titip Jual (Merah)"
              : "Nota Titip Jual (Putih)",
        subtitle: `${storeName} • ${salesName} • ${timeLabel}${note.cancelReason ? ` • ${note.cancelReason}` : ""}`,
        rightText: formatRupiah(totalValue),
        icon: "receipt",
        iconBg: isCancelled ? C.errorBg : isCompleted ? C.successBg : C.warningBg,
        iconFg: isCancelled ? C.error : isCompleted ? C.success : C.onWarning,
        rightColor: isCancelled ? C.error : isCompleted ? C.success : C.onSurface,
        createdAt: note.createdAt,
        targetRoute: { pathname: "/notes/[id]", params: { id: note.id } },
      });
    }

    entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return entries;
  }, [movements, notes, productMap, products, salesMap, settlements, storeMap]);

  const filtered = useMemo(() => {
    if (filter === "ALL") return activities;
    return activities.filter((item) => item.category === filter);
  }, [activities, filter]);

  const tabs: { key: ActivityCategory; label: string }[] = [
    { key: "ALL", label: "Semua" },
    { key: "SETTLEMENT", label: "Setoran" },
    { key: "STOCK", label: "Stok" },
    { key: "NOTE", label: "Nota" },
  ];

  return (
    <ScreenFrame>
      <BlueHeader
        title="Riwayat Aktivitas"
        subtitle="Catatan stok, setoran, dan nota"
        showBack
      />
      <SheetBody>
        <View style={s.filterRow}>
          {tabs.map((tab) => {
            const active = filter === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setFilter(tab.key)}
                style={[s.filterPill, active && s.filterPillActive]}
              >
                <Text style={[s.filterText, active && s.filterTextActive]}>{tab.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
          renderItem={({ item }) => (
            <Pressable
              disabled={!item.targetRoute}
              onPress={() => {
                if (item.targetRoute) router.push(item.targetRoute as any);
              }}
              style={({ pressed }) => [s.card, item.targetRoute && pressed && { opacity: 0.78 }]}
            >
              <View style={[s.iconCircle, { backgroundColor: item.iconBg }]}>
                <AppIcon name={item.icon} size={19} color={item.iconFg} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.cardTitle}>{item.title}</Text>
                <Text style={s.cardSub} numberOfLines={2}>
                  {item.subtitle}
                </Text>
              </View>
              <Text style={[s.rightVal, { color: item.rightColor }]}>{item.rightText}</Text>
              {item.targetRoute ? <AppIcon name="chevron-right" size={18} color={C.muted} /> : null}
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>Belum ada riwayat aktivitas pada kategori ini.</Text>
            </View>
          }
        />
      </SheetBody>
      <OwnerBottomNav active="lainnya" />
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  filterPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9999,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.outline,
    alignItems: "center",
  },
  filterPillActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  filterText: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  filterTextActive: {
    color: C.onPrimary,
  },
  listContent: {
    padding: 16,
    paddingTop: 8,
    paddingBottom: 32,
    gap: 10,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: "center",
    alignItems: "center",
  },
  cardTitle: {
    fontSize: 14,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  cardSub: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 2,
  },
  rightVal: {
    fontSize: 13,
    fontFamily: FontFamily.headingExtraBold,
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
  },
});
