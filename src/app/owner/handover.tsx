import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { BlueHeader, FormSheetModal, OwnerBottomNav, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, formatRupiah, formatShortDate, WireframeTheme } from "@/constants/theme";
import { calculateRemainingConsignment } from "@/services/domainRules";
import { fetchActiveSalesAccounts, fetchStores } from "@/services/inventoryService";
import { fetchNotes, NoteWithItems, subscribeNotes } from "@/services/noteService";
import { handoverNoteAssignment } from "@/services/settlementService";
import { Profile, Store } from "@/types/domain";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

export default function OwnerTagihanScreen() {
  const [notes, setNotes] = useState<NoteWithItems[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [salesAccounts, setSalesAccounts] = useState<Profile[]>([]);
  const [selectedSalesId, setSelectedSalesId] = useState<string>("ALL");
  const [refreshing, setRefreshing] = useState(false);

  const [handoverTarget, setHandoverTarget] = useState<NoteWithItems | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [nts, stList, accs] = await Promise.all([
        fetchNotes({ activeConsignmentOnly: true, limit: 200 }),
        fetchStores(),
        fetchActiveSalesAccounts(),
      ]);
      setNotes(nts);
      setStores(stList);
      setSalesAccounts(accs);
    } catch (err: any) {
      console.warn("Gagal memuat tagihan:", err?.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      return subscribeNotes((n) => setNotes([...n]));
    }, [loadData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  };

  const storeMap = useMemo(() => new Map(stores.map((st) => [st.id, st.name])), [stores]);
  const salesMap = useMemo(() => new Map(salesAccounts.map((a) => [a.id, a.fullName])), [salesAccounts]);
  const activeSales = useMemo(() => salesAccounts.filter((a) => a.isActive), [salesAccounts]);

  const activeBillings = useMemo(() => {
    return notes.filter((entry) => {
      if (entry.note.noteType !== "CONSIGNMENT" || entry.note.lifecycleStatus !== "ACTIVE") return false;
      const totalRem = entry.items.reduce((sum, it) => sum + calculateRemainingConsignment(it), 0);
      if (totalRem <= 0) return false;
      if (selectedSalesId !== "ALL" && entry.note.assignedSalesId !== selectedSalesId) return false;
      return true;
    });
  }, [notes, selectedSalesId]);

  const summary = useMemo(() => {
    let totalBottles = 0;
    let totalValue = 0;
    for (const entry of activeBillings) {
      for (const it of entry.items) {
        const rem = calculateRemainingConsignment(it);
        totalBottles += rem;
        totalValue += rem * it.storePriceSnapshot;
      }
    }
    return { totalBottles, totalValue };
  }, [activeBillings]);

  const handleAssignSales = async (newSalesId: string) => {
    if (!handoverTarget) return;
    setSubmitting(true);
    try {
      await handoverNoteAssignment(handoverTarget.note.id, newSalesId);
      setHandoverTarget(null);
      showMsg("Berhasil", "Tugas penagihan berhasil dipindahkan ke sales pengganti.");
    } catch (err: any) {
      showMsg("Gagal Pindah Tugas", err?.message || "Terjadi kesalahan.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title="Tagihan"
        subtitle="Nota merah & putih bersisa"
      />
      <SheetBody>
        <FlatList
          data={activeBillings}
          keyExtractor={(item) => item.note.id}
          contentContainerStyle={s.listContent}
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
          ListHeaderComponent={
            <View style={s.headerBlock}>
              <View style={s.heroBlueCard}>
                <Text style={s.heroLabel}>Total Nilai Titipan</Text>
                <Text style={s.heroValue}>{formatRupiah(summary.totalValue)}</Text>
                <Text style={s.heroSub}>
                  {activeBillings.length} nota • {summary.totalBottles} botol belum laku
                </Text>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow}>
                <Pressable
                  onPress={() => setSelectedSalesId("ALL")}
                  style={[s.filterPill, selectedSalesId === "ALL" && s.filterPillActive]}
                >
                  <Text style={[s.filterText, selectedSalesId === "ALL" && s.filterTextActive]}>
                    Semua Sales
                  </Text>
                </Pressable>
                {salesAccounts.map((acc) => (
                  <Pressable
                    key={acc.id}
                    onPress={() => setSelectedSalesId(acc.id)}
                    style={[s.filterPill, selectedSalesId === acc.id && s.filterPillActive]}
                  >
                    <Text style={[s.filterText, selectedSalesId === acc.id && s.filterTextActive]}>
                      {acc.fullName}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          }
          renderItem={({ item }) => {
            const totalInitial = item.items.reduce((sum, it) => sum + it.qtyInitial, 0);
            const totalRem = item.items.reduce((sum, it) => sum + calculateRemainingConsignment(it), 0);
            const remValue = item.items.reduce(
              (sum, it) => sum + calculateRemainingConsignment(it) * it.storePriceSnapshot,
              0
            );
            const isRed = item.note.colorStatus === "RED";

            return (
              <View style={s.card}>
                <Pressable
                  onPress={() => router.push({ pathname: "/notes/[id]", params: { id: item.note.id } })}
                  style={s.cardTop}
                >
                  <View style={[s.circleIcon, { backgroundColor: isRed ? C.errorBg : C.successBg }]}>
                    <AppIcon name="store" size={18} color={isRed ? C.error : C.success} />
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={s.rowBetween}>
                      <Text style={s.storeName} numberOfLines={1}>
                        {storeMap.get(item.note.storeId) ?? "Toko"}
                      </Text>
                      <View style={[s.badge, isRed ? { backgroundColor: C.error } : s.whiteBadge]}>
                        <Text style={[s.badgeText, isRed ? { color: C.onPrimary } : { color: C.onSurface }]}>
                          {isRed ? "Nota Merah" : "Nota Putih"}
                        </Text>
                      </View>
                    </View>
                    <Text style={s.meta}>
                      {formatShortDate(item.note.createdAt)} • {salesMap.get(item.note.assignedSalesId) ?? "Sales"}
                    </Text>
                    <View style={s.rowBetween}>
                      <Text style={s.qtyText}>
                        {totalInitial} botol • <Text style={s.sisaHighlight}>sisa {totalRem}</Text>
                      </Text>
                      <Text style={s.valText}>{formatRupiah(remValue)}</Text>
                    </View>
                  </View>
                </Pressable>

                <Pressable onPress={() => setHandoverTarget(item)} style={s.handoverBtn}>
                  <Text style={s.handoverBtnText}>Pindahkan Tugas Tagih</Text>
                </Pressable>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>Tidak ada tagihan aktif saat ini.</Text>
            </View>
          }
        />
      </SheetBody>

      <FormSheetModal visible={Boolean(handoverTarget)} onClose={() => setHandoverTarget(null)}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>Pindah Tugas Penagihan</Text>
          <Text style={s.modalSub}>
            Pilih sales aktif pengganti untuk menagih nota di{" "}
            {handoverTarget ? storeMap.get(handoverTarget.note.storeId) ?? "Toko" : ""}.
          </Text>
          <View style={{ gap: 8, marginTop: 8 }}>
            {activeSales.map((acc) => (
              <Pressable
                key={acc.id}
                disabled={submitting}
                onPress={() => void handleAssignSales(acc.id)}
                style={s.salesPickBtn}
              >
                <Text style={s.salesPickText}>{acc.fullName}</Text>
                <Text style={s.salesPickHint}>
                  {handoverTarget?.note.assignedSalesId === acc.id ? "Saat ini" : "Pilih"}
                </Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => setHandoverTarget(null)} style={s.closeBtn}>
            <Text style={s.closeBtnText}>Tutup</Text>
          </Pressable>
        </View>
      </FormSheetModal>

      <OwnerBottomNav active="tagihan" />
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
  },
  filterRow: {
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.outline,
  },
  filterPillActive: {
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
    gap: 12,
  },
  cardTop: {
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
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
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
  meta: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  qtyText: {
    fontSize: 13,
    fontFamily: FontFamily.bodyMedium,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  sisaHighlight: {
    color: C.error,
    fontFamily: FontFamily.bodyBold,
  },
  valText: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.error,
    fontVariant: ["tabular-nums"],
  },
  handoverBtn: {
    paddingVertical: 11,
    borderRadius: 9999,
    backgroundColor: C.primaryContainer,
    alignItems: "center",
  },
  handoverBtnText: {
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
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
  modalCard: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: C.card,
    padding: 20,
    gap: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  modalSub: {
    fontSize: 13,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  salesPickBtn: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 13,
    borderRadius: 14,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
  },
  salesPickText: {
    fontSize: 14,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  salesPickHint: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
  },
  closeBtn: {
    marginTop: 8,
    paddingVertical: 12,
    borderRadius: 9999,
    backgroundColor: C.surface,
    alignItems: "center",
  },
  closeBtnText: {
    color: C.muted,
    fontFamily: FontFamily.headingBold,
  },
});
