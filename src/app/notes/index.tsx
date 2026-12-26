import React, { useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import {
  BlueHeader,
  OwnerBottomNav,
  SalesBottomNav,
  ScreenFrame,
  SheetBody,
} from "@/components/wireframe-shell";
import { SyncTag } from "@/components/sync-tag";
import { FontFamily, formatRupiah, formatShortDate, WireframeTheme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { calculateRemainingConsignment } from "@/services/domainRules";
import { fetchStores, getCachedStores } from "@/services/inventoryService";
import { fetchNotes, getCachedNotes, NoteWithItems, subscribeNotes } from "@/services/noteService";
import { fetchUnsettledPayments } from "@/services/settlementService";
import { NotePayment, Store } from "@/types/domain";

const C = WireframeTheme.colors;

type NoteFilter = "ALL" | "RED" | "WHITE_PARTIAL" | "COMPLETED" | "CANCELLED";

export default function NotesListScreen() {
  const { profile } = useAuth();
  const isOwner = profile?.role === "owner";
  const params = useLocalSearchParams<{ filter?: string }>();

  const [notes, setNotes] = useState<NoteWithItems[]>(() => getCachedNotes());
  const [stores, setStores] = useState<Store[]>(() => getCachedStores());
  const [unsettledPayments, setUnsettledPayments] = useState<NotePayment[]>([]);
  const [filter, setFilter] = useState<NoteFilter>(
    params.filter === "RED"
      ? "RED"
      : params.filter === "WHITE"
        ? "WHITE_PARTIAL"
        : "ALL"
  );
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const PAGE_SIZE = 50;

  const loadData = useCallback(async (force = false) => {
    try {
      const [nts, stList, unsettled] = await Promise.all([
        fetchNotes({ limit: PAGE_SIZE, force }),
        fetchStores({ force }),
        isOwner ? fetchUnsettledPayments().catch(() => [] as NotePayment[]) : Promise.resolve([] as NotePayment[]),
      ]);
      setNotes(nts);
      setHasMore(nts.length >= PAGE_SIZE);
      setStores(stList);
      setUnsettledPayments(unsettled);
    } catch (err: any) {
      console.warn("Gagal memuat daftar nota:", err?.message);
    }
  }, [isOwner]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || notes.length === 0) return;
    setLoadingMore(true);
    try {
      const lastCreatedAt = notes[notes.length - 1].note.createdAt;
      const older = await fetchNotes({ beforeCreatedAt: lastCreatedAt, limit: PAGE_SIZE });
      if (older.length > 0) {
        setNotes((prev) => {
          const existingIds = new Set(prev.map((n) => n.note.id));
          return [...prev, ...older.filter((n) => !existingIds.has(n.note.id))];
        });
      }
      setHasMore(older.length >= PAGE_SIZE);
    } catch (err: any) {
      console.warn("Gagal memuat nota lama:", err?.message);
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, notes]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      return subscribeNotes((n) => setNotes([...n]));
    }, [loadData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData(true);
    } finally {
      setRefreshing(false);
    }
  };

  const storeMap = useMemo(() => new Map(stores.map((st) => [st.id, st.name])), [stores]);
  const unsettledNoteIds = useMemo(
    () => new Set(unsettledPayments.map((p) => p.noteId)),
    [unsettledPayments]
  );

  const activeSummary = useMemo(() => {
    const active = notes.filter(
      (n) => n.note.noteType === "CONSIGNMENT" && n.note.lifecycleStatus === "ACTIVE"
    );
    let bottles = 0;
    let value = 0;
    for (const n of active) {
      for (const it of n.items) {
        const rem = calculateRemainingConsignment(it);
        bottles += rem;
        value += rem * it.storePriceSnapshot;
      }
    }
    return { count: active.length, bottles, value };
  }, [notes]);

  const filteredNotes = useMemo(() => {
    return notes.filter((entry) => {
      const rem = entry.items.reduce((sum, it) => sum + calculateRemainingConsignment(it), 0);
      if (filter === "RED") {
        return entry.note.lifecycleStatus === "ACTIVE" && entry.note.colorStatus === "RED";
      }
      if (filter === "WHITE_PARTIAL") {
        return entry.note.lifecycleStatus === "ACTIVE" && entry.note.colorStatus === "WHITE" && rem > 0;
      }
      if (filter === "COMPLETED") {
        return entry.note.lifecycleStatus === "COMPLETED";
      }
      if (filter === "CANCELLED") {
        return entry.note.lifecycleStatus === "CANCELLED";
      }
      return true;
    });
  }, [filter, notes]);

  return (
    <ScreenFrame>
      <BlueHeader
        title="Daftar Nota"
        subtitle={`${filteredNotes.length} nota tercatat`}
      />
      <SheetBody>
        <FlatList
          data={filteredNotes}
          keyExtractor={(item) => item.note.id}
          contentContainerStyle={s.listContent}
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
          ListHeaderComponent={
            <View style={s.headerBlock}>
              <View style={s.heroBlueCard}>
                <View style={s.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.heroLabel}>Nilai Titipan Aktif</Text>
                    <Text style={s.heroValue}>{formatRupiah(activeSummary.value)}</Text>
                    <Text style={s.heroSub}>
                      {activeSummary.count} nota aktif • {activeSummary.bottles} botol titip jual
                    </Text>
                  </View>
                  <View style={s.heroBottleTile}>
                    <AppIcon name="bottle" size={26} color={C.primary} />
                  </View>
                </View>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterScroll}>
                {[
                  { key: "ALL", label: "Semua" },
                  { key: "RED", label: "Merah" },
                  { key: "WHITE_PARTIAL", label: "Putih (Sisa > 0)" },
                  { key: "COMPLETED", label: "Selesai" },
                  { key: "CANCELLED", label: "Batal" },
                ].map((tab) => (
                  <Pressable
                    key={tab.key}
                    onPress={() => setFilter(tab.key as NoteFilter)}
                    style={[s.filterChip, filter === tab.key && s.filterChipActive]}
                  >
                    <Text style={[s.filterText, filter === tab.key && s.filterTextActive]}>{tab.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          }
          renderItem={({ item }) => {
            const isCancelled = item.note.lifecycleStatus === "CANCELLED";
            const isUpfront = item.note.noteType === "UPFRONT";
            const totalInitial = item.items.reduce((sum, it) => sum + it.qtyInitial, 0);
            const totalPaid = item.items.reduce((sum, it) => sum + it.qtyPaid, 0);
            const totalRem = item.items.reduce((sum, it) => sum + calculateRemainingConsignment(it), 0);
            const remValue = item.items.reduce(
              (sum, it) => sum + calculateRemainingConsignment(it) * it.storePriceSnapshot,
              0
            );
            const paidValue = item.items.reduce(
              (sum, it) => sum + it.qtyPaid * it.storePriceSnapshot,
              0
            );

            const isRed = !isCancelled && item.note.colorStatus === "RED";
            const isWhitePartial = !isCancelled && !isUpfront && totalPaid > 0 && totalRem > 0;
            const isConsignmentDone = !isCancelled && !isUpfront && totalRem === 0;
            const showUnsettledBadge =
              isOwner && !isCancelled && !isRed && unsettledNoteIds.has(item.note.id);

            const valueCaption = isCancelled
              ? "Dibatalkan"
              : isRed
                ? "Nilai titipan"
                : isWhitePartial
                  ? "Sisa titipan"
                  : "Dibayar";

            const valueAmount = isCancelled
              ? formatRupiah(
                  item.items.reduce((sum, it) => sum + it.qtyInitial * it.storePriceSnapshot, 0)
                )
              : isRed || isWhitePartial
                ? formatRupiah(remValue)
                : formatRupiah(paidValue);

            return (
              <Pressable
                onPress={() => router.push({ pathname: "/notes/[id]", params: { id: item.note.id } })}
                style={s.card}
              >
                <View style={s.cardRow}>
                  <View
                    style={[
                      s.circleIcon,
                      isCancelled
                        ? { backgroundColor: C.outline }
                        : isRed
                          ? { backgroundColor: C.errorBg }
                          : { backgroundColor: C.successBg },
                    ]}
                  >
                    <AppIcon
                      name="receipt"
                      size={18}
                      color={isCancelled ? C.muted : isRed ? C.error : C.success}
                    />
                  </View>

                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={s.rowBetween}>
                      <Text style={[s.storeName, isCancelled && s.strike]} numberOfLines={1}>
                        {storeMap.get(item.note.storeId) ?? "Toko"}
                      </Text>
                      <View style={s.badgeCol}>
                        <View
                          style={[
                            s.badge,
                            isCancelled
                              ? { backgroundColor: C.outline }
                              : isRed
                                ? { backgroundColor: C.error }
                                : s.whiteBadge,
                          ]}
                        >
                          <Text
                            style={[
                              s.badgeText,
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
                        {showUnsettledBadge ? (
                          <View style={[s.badge, s.unsettledBadge]}>
                            <Text style={[s.badgeText, { color: C.onWarning }]}>Belum Setor</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    <Text style={s.dateText}>
                      {formatShortDate(item.note.createdAt)} • {isUpfront ? "Bayar di Awal" : "Titip Jual"}
                    </Text>
                    <SyncTag state={item.note.syncState} />

                    <View style={[s.rowBetween, { marginTop: 4 }]}>
                      <View style={s.qtyRow}>
                        <Text style={[s.qtyText, isCancelled && s.strike]}>{totalInitial} botol</Text>
                        {isWhitePartial ? (
                          <View style={s.sisaChip}>
                            <Text style={s.sisaChipText}>Sisa {totalRem}</Text>
                          </View>
                        ) : isConsignmentDone ? (
                          <Text style={s.habisText}>• habis</Text>
                        ) : null}
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={s.valCaption}>{valueCaption}</Text>
                        <Text
                          style={[
                            s.valText,
                            isCancelled && s.strike,
                            (isRed || isWhitePartial) && { color: C.error },
                          ]}
                        >
                          {valueAmount}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          }}
          ListFooterComponent={
            hasMore ? (
              <Pressable onPress={() => void loadMore()} disabled={loadingMore} style={s.loadMoreBtn}>
                <Text style={s.loadMoreText}>
                  {loadingMore ? "Memuat nota lama..." : "Muat lebih banyak"}
                </Text>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>Belum ada nota pada kategori ini.</Text>
            </View>
          }
        />
      </SheetBody>
      {isOwner ? <OwnerBottomNav active="tagihan" /> : <SalesBottomNav active="nota" />}
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  listContent: {
    padding: 16,
    paddingBottom: 28,
    gap: 12,
  },
  headerBlock: {
    gap: 12,
    marginBottom: 4,
  },
  heroBlueCard: {
    backgroundColor: C.primary,
    borderRadius: 20,
    padding: 18,
  },
  heroLabel: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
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
  filterScroll: {
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.outline,
  },
  filterChipActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  filterText: {
    fontSize: 12,
    fontFamily: FontFamily.headingSemiBold,
    color: C.muted,
  },
  filterTextActive: {
    color: C.onPrimary,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  circleIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  storeName: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    flexShrink: 1,
  },
  dateText: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  badgeCol: {
    alignItems: "flex-end",
    gap: 4,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  unsettledBadge: {
    backgroundColor: C.warningBg,
  },
  whiteBadge: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.onSurface,
  },
  badgeText: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
  },
  qtyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  qtyText: {
    fontSize: 13,
    fontFamily: FontFamily.bodyMedium,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  sisaChip: {
    backgroundColor: C.warningBg,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  sisaChipText: {
    color: C.error,
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
  },
  habisText: {
    color: C.success,
    fontSize: 12,
    fontFamily: FontFamily.bodySemiBold,
  },
  valCaption: {
    fontSize: 10,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  valText: {
    fontSize: 14,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  strike: {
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
  },
  loadMoreBtn: {
    backgroundColor: C.card,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: C.outline,
    paddingVertical: 11,
    alignItems: "center",
    marginTop: 4,
  },
  loadMoreText: {
    color: C.primary,
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
  },
});
