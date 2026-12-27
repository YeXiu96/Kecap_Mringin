import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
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
  OwnerBottomNav,
  SalesBottomNav,
  ScreenFrame,
  SheetBody,
} from "@/components/wireframe-shell";
import { SyncTag } from "@/components/sync-tag";
import { FontFamily, formatRupiah, formatShortDate, formatShortTime, WireframeTheme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { notifyOwnersRemote, notifyUserRemote } from "@/lib/notificationService";
import { calculateExpectedSettlement, reconcileCashFormula } from "@/services/calculationService";
import { calculateRemainingConsignment, isSameCalendarDay } from "@/services/domainRules";
import {
  fetchActiveSalesAccounts,
  fetchSalesInventory,
  fetchStockMovements,
  getCachedSalesAccounts,
  getCachedSalesInventory,
  getCachedStockMovements,
} from "@/services/inventoryService";
import { fetchNotes, getCachedNotes, NoteWithItems } from "@/services/noteService";
import {
  confirmSettlement,
  fetchSettlements,
  fetchUnsettledPayments,
  getCachedSettlements,
  submitDailySettlement,
  subscribeSettlements,
} from "@/services/settlementService";
import { NotePayment, Profile, SalesInventory, Settlement, StockMovement } from "@/types/domain";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

type OwnerFilter = "ALL" | "PENDING" | "DISCREPANCY" | "CONFIRMED";

export default function SettlementsScreen() {
  const { profile } = useAuth();
  const isOwner = profile?.role === "owner";

  const [settlements, setSettlements] = useState<Settlement[]>(() => getCachedSettlements());
  const [unsettledPayments, setUnsettledPayments] = useState<NotePayment[]>([]);
  const [inventory, setInventory] = useState<SalesInventory[]>(() => getCachedSalesInventory());
  const [movements, setMovements] = useState<StockMovement[]>(() => getCachedStockMovements());
  const [notes, setNotes] = useState<NoteWithItems[]>(() => getCachedNotes());
  const [salesAccounts, setSalesAccounts] = useState<Profile[]>(() => getCachedSalesAccounts());
  const [ownerFilter, setOwnerFilter] = useState<OwnerFilter>("ALL");
  const [refreshing, setRefreshing] = useState(false);

  const [noteInput, setNoteInput] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [verifyTarget, setVerifyTarget] = useState<Settlement | null>(null);
  const [discrepancyNote, setDiscrepancyNote] = useState("");

  const loadData = useCallback(async (force = false) => {
    if (!profile) return;
    try {
      const list = await fetchSettlements(isOwner ? undefined : profile.id, { force });
      setSettlements(list);
      if (isOwner) {
        const accounts = await fetchActiveSalesAccounts({ force });
        setSalesAccounts(accounts);
      } else {
        const [payments, inv, movs, nts] = await Promise.all([
          fetchUnsettledPayments(profile.id),
          fetchSalesInventory(profile.id, { force }),
          fetchStockMovements({ salesId: profile.id, limit: 150, force }),
          fetchNotes({ limit: 100, force }),
        ]);
        setUnsettledPayments(payments);
        setInventory(inv);
        setMovements(movs);
        setNotes(nts);
      }
    } catch (err: any) {
      console.warn("Gagal memuat setoran:", err?.message);
    }
  }, [isOwner, profile]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      return subscribeSettlements((list) => setSettlements([...list]));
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

  const salesMap = useMemo(() => {
    const map = new Map(salesAccounts.map((a) => [a.id, a.fullName]));
    if (profile) map.set(profile.id, profile.fullName);
    return map;
  }, [profile, salesAccounts]);

  const expectedSummary = useMemo(
    () => calculateExpectedSettlement(unsettledPayments, inventory),
    [inventory, unsettledPayments]
  );

  const salesDailyRekap = useMemo(() => {
    let takenBottles = 0;
    let withdrawnBottles = 0;
    let deliveredBottles = 0;

    for (const m of movements) {
      if (m.cancelledAt || !isSameCalendarDay(m.createdAt)) continue;
      if (m.movementType === "WAREHOUSE_TO_SALES" || m.movementType === "SALES_PICKUP") {
        takenBottles += m.qty;
      } else if (m.movementType === "CONSIGNMENT_RETURN_GOOD") {
        withdrawnBottles += m.qty;
      } else if (m.movementType === "SOLD_UPFRONT" || m.movementType === "CONSIGNMENT_OUT") {
        deliveredBottles += m.qty;
      }
    }

    const paidBottles = unsettledPayments.reduce((sum, p) => sum + p.qtyPaid, 0);
    const paidStoreBill = unsettledPayments.reduce((sum, p) => sum + p.amountReceived, 0);

    let unpaidRedBottles = 0;
    let unpaidRedValue = 0;
    for (const entry of notes) {
      if (
        entry.note.noteType !== "CONSIGNMENT" ||
        entry.note.lifecycleStatus !== "ACTIVE" ||
        entry.note.colorStatus !== "RED" ||
        !isSameCalendarDay(entry.note.createdAt)
      ) {
        continue;
      }
      for (const it of entry.items) {
        const rem = calculateRemainingConsignment(it);
        unpaidRedBottles += rem;
        unpaidRedValue += rem * it.storePriceSnapshot;
      }
    }

    return {
      takenBottles,
      withdrawnBottles,
      deliveredBottles,
      paidBottles,
      paidStoreBill,
      unpaidRedBottles,
      unpaidRedValue,
    };
  }, [movements, notes, unsettledPayments]);

  const ownerTotals = useMemo(() => {
    const totalReported = settlements.reduce((sum, st) => sum + st.submittedCash, 0);
    const pendingCount = settlements.filter((st) => st.status === "PENDING").length;
    const diffCount = settlements.filter((st) => st.status === "DISCREPANCY").length;
    return { totalReported, pendingCount, diffCount };
  }, [settlements]);

  const displayedSettlements = useMemo(() => {
    if (!isOwner || ownerFilter === "ALL") return settlements;
    return settlements.filter((st) => st.status === ownerFilter);
  }, [isOwner, ownerFilter, settlements]);

  const handleSubmitSettlement = async () => {
    if (!profile) return;
    if (
      unsettledPayments.length === 0 &&
      expectedSummary.expectedGoodStock === 0 &&
      expectedSummary.expectedDamagedStock === 0
    ) {
      showMsg("Belum Ada Setoran", "Belum ada pembayaran atau stok untuk disetorkan.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitDailySettlement({
        submittedCash: expectedSummary.expectedCash,
        submittedGoodStock: expectedSummary.expectedGoodStock,
        submittedDamagedStock: expectedSummary.expectedDamagedStock,
        discrepancyNote: noteInput.trim() || undefined,
        salesId: profile.id,
      });
      setNoteInput("");
      await loadData();
      // Kirim Remote Push ke HP Owner agar segera diverifikasi
      void notifyOwnersRemote(
        `Setoran Harian dari ${profile.fullName || "Sales"}`,
        `Setoran ${formatRupiah(expectedSummary.expectedCash)} menunggu verifikasi Anda.`,
        "/settlements"
      );
      showMsg(
        res.queued ? "Tersimpan di HP" : "Setoran Terkirim",
        res.queued
          ? "Setoran belum terkirim ke Owner dan akan dikirim otomatis saat ada sinyal."
          : "Laporan setoran harian menunggu verifikasi Owner."
      );
    } catch (err: any) {
      showMsg("Gagal Mengirim Setoran", err?.message || "Terjadi kesalahan.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerVerify = async (isMatch: boolean) => {
    if (!verifyTarget) return;
    if (!isMatch && !discrepancyNote.trim()) {
      showMsg("Catatan Selisih", "Isi keterangan selisih terlebih dahulu.");
      return;
    }
    setSubmitting(true);
    try {
      await confirmSettlement({
        settlementId: verifyTarget.id,
        isMatch,
        discrepancyNote: isMatch ? undefined : discrepancyNote.trim(),
      });
      // Kirim Remote Push ke HP Sales yang bersangkutan
      void notifyUserRemote(
        verifyTarget.salesId,
        isMatch ? "Setoran Diverifikasi Cocok" : "Selisih Setoran Dicatat",
        isMatch
          ? "Laporan setoran harian Anda telah dikonfirmasi cocok oleh Owner."
          : `Owner mencatat selisih setoran: ${discrepancyNote.trim()}`,
        "/settlements"
      );
      setVerifyTarget(null);
      setDiscrepancyNote("");
      await loadData();
      showMsg("Berhasil", isMatch ? "Setoran dikonfirmasi cocok." : "Selisih setoran dicatat.");
    } catch (err: any) {
      showMsg("Gagal Verifikasi", err?.message || "Terjadi kesalahan.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title={isOwner ? "Setoran" : "Setoran Sales"}
        subtitle={
          isOwner
            ? "Pilih setoran sales untuk diverifikasi"
            : `${profile?.fullName ?? "Sales"} • Laporan harian`
        }
      />
      <SheetBody>
        <FlatList
          data={displayedSettlements}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.listContent}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
          ListHeaderComponent={
            isOwner ? (
              <View style={s.headerBlock}>
                <View style={s.heroBlueCard}>
                  <View style={s.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.heroLabel}>Total Setoran Dilaporkan</Text>
                      <Text style={s.heroValue}>{formatRupiah(ownerTotals.totalReported)}</Text>
                      <Text style={s.heroSub}>
                        {settlements.length} setoran • {ownerTotals.pendingCount} menunggu, {ownerTotals.diffCount} selisih
                      </Text>
                    </View>
                    <View style={s.heroBottleTile}>
                      <AppIcon name="bottle" size={26} color={C.primary} />
                    </View>
                  </View>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterScroll}>
                  {[
                    { key: "ALL" as const, label: "Semua" },
                    { key: "PENDING" as const, label: "Menunggu" },
                    { key: "DISCREPANCY" as const, label: "Selisih" },
                    { key: "CONFIRMED" as const, label: "Cocok" },
                  ].map((tab) => (
                    <Pressable
                      key={tab.key}
                      onPress={() => setOwnerFilter(tab.key)}
                      style={[s.filterChip, ownerFilter === tab.key && s.filterChipActive]}
                    >
                      <Text style={[s.filterText, ownerFilter === tab.key && s.filterTextActive]}>
                        {tab.label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : (
              <View style={s.headerBlock}>
                {/* Hero Biru Setoran Sales sesuai mockup */}
                <View style={s.heroBlueCard}>
                  <View style={s.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.heroLabel}>Total Uang Disetor ke Owner</Text>
                      <Text style={s.heroValue}>{formatRupiah(expectedSummary.expectedCash)}</Text>
                      <Text style={s.heroSub}>
                        {salesDailyRekap.paidBottles} botol • Bagian sales {formatRupiah(expectedSummary.expectedSalesMargin)}
                      </Text>
                    </View>
                    <View style={s.heroBottleTile}>
                      <AppIcon name="bottle" size={26} color={C.primary} />
                    </View>
                  </View>
                </View>

                <View style={s.formCard}>
                  <Text style={s.sectionTitle}>Rekap Botol Hari Ini</Text>

                  <View style={s.rekapRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.primaryContainer }]}>
                      <AppIcon name="truck" size={18} color={C.primary} />
                    </View>
                    <Text style={s.rekapLabel}>Botol Diambil</Text>
                    <Text style={s.rekapVal}>{salesDailyRekap.takenBottles} botol</Text>
                  </View>

                  <View style={s.rekapRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.warningBg }]}>
                      <AppIcon name="transfer" size={18} color={C.onWarning} />
                    </View>
                    <Text style={s.rekapLabel}>Botol Ditarik (Titip)</Text>
                    <Text style={s.rekapVal}>{salesDailyRekap.withdrawnBottles} botol</Text>
                  </View>

                  <View style={s.rekapRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.successBg }]}>
                      <AppIcon name="store" size={18} color={C.success} />
                    </View>
                    <Text style={s.rekapLabel}>Botol Diserahkan ke Toko</Text>
                    <Text style={[s.rekapVal, { color: C.success }]}>
                      {salesDailyRekap.deliveredBottles} botol
                    </Text>
                  </View>

                  {/* Breakdown Nota Putih & Nota Merah */}
                  <View style={s.breakdownBox}>
                    <View style={s.rowBetween}>
                      <View style={s.rowLeft}>
                        <View style={s.whitePill}>
                          <Text style={s.whitePillText}>Nota Putih</Text>
                        </View>
                        <Text style={s.meta}>{salesDailyRekap.paidBottles} botol</Text>
                      </View>
                      <Text style={[s.rekapVal, { color: C.success }]}>
                        {formatRupiah(salesDailyRekap.paidStoreBill)}
                      </Text>
                    </View>
                    <Text style={s.meta}>
                      Setor Owner {formatRupiah(expectedSummary.expectedCash)} • Sales{" "}
                      {formatRupiah(expectedSummary.expectedSalesMargin)}
                    </Text>

                    <View style={[s.rowBetween, { marginTop: 6 }]}>
                      <View style={s.rowLeft}>
                        <View style={s.redPill}>
                          <Text style={s.redPillText}>Nota Merah</Text>
                        </View>
                        <Text style={s.meta}>{salesDailyRekap.unpaidRedBottles} botol</Text>
                      </View>
                      <Text style={[s.rekapVal, { color: C.error }]}>
                        {formatRupiah(salesDailyRekap.unpaidRedValue)}
                      </Text>
                    </View>
                    <Text style={s.meta}>Nilai titipan (belum dibayar toko)</Text>
                  </View>

                  <View style={s.rekapRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.errorBg }]}>
                      <AppIcon name="photo" size={18} color={C.error} />
                    </View>
                    <Text style={s.rekapLabel}>Botol Rusak</Text>
                    <Text style={[s.rekapVal, { color: C.error }]}>
                      {expectedSummary.expectedDamagedStock} botol
                    </Text>
                  </View>

                  <View style={s.rekapRow}>
                    <View style={[s.circleIcon, { backgroundColor: C.primaryContainer }]}>
                      <AppIcon name="inventory" size={18} color={C.primary} />
                    </View>
                    <Text style={s.rekapLabel}>Sisa Dibawa Sales</Text>
                    <Text style={[s.rekapVal, { color: C.primary }]}>
                      {expectedSummary.expectedGoodStock} botol
                    </Text>
                  </View>

                  <Text style={s.label}>Catatan (Opsional)</Text>
                  <TextInput
                    style={s.input}
                    value={noteInput}
                    onChangeText={setNoteInput}
                    placeholder="Keterangan tambahan jika ada selisih"
                    placeholderTextColor={C.muted}
                  />

                  <Pressable
                    onPress={() => void handleSubmitSettlement()}
                    disabled={submitting}
                    style={s.btnPrimary}
                  >
                    <Text style={s.btnPrimaryText}>
                      {submitting ? "Mengirim..." : "Kirim Setoran"}
                    </Text>
                  </Pressable>
                </View>

                <Text style={s.sectionTitle}>Riwayat Setoran Sebelumnya</Text>
              </View>
            )
          }
          renderItem={({ item }) => {
            const cashCheck = reconcileCashFormula(item.expectedCash, item.submittedCash);
            const badgeStyle =
              item.status === "CONFIRMED"
                ? { bg: C.success, iconBg: C.successBg, fg: C.onPrimary, iconFg: C.success, label: "Cocok" }
                : item.status === "DISCREPANCY"
                  ? { bg: C.error, iconBg: C.errorBg, fg: C.onPrimary, iconFg: C.error, label: "Selisih" }
                  : { bg: C.warning, iconBg: C.warningBg, fg: C.onWarning, iconFg: C.onWarning, label: "Menunggu" };

            return (
              <Pressable
                onPress={() => {
                  if (isOwner) {
                    router.push(`/settlements/${item.id}` as any);
                  }
                }}
                style={s.card}
              >
                <View style={s.cardRow}>
                  <View style={[s.circleIcon, { backgroundColor: badgeStyle.iconBg }]}>
                    <AppIcon
                      name={isOwner ? "person" : "check"}
                      size={18}
                      color={badgeStyle.iconFg}
                    />
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={s.rowBetween}>
                      <Text style={s.cardTitle}>
                        {isOwner ? salesMap.get(item.salesId) ?? "Sales" : formatShortDate(item.settlementDate)}
                      </Text>
                      <View style={[s.badge, { backgroundColor: badgeStyle.bg }]}>
                        <Text style={[s.badgeText, { color: badgeStyle.fg }]}>{badgeStyle.label}</Text>
                      </View>
                    </View>

                    <Text style={s.meta}>
                      {isOwner
                        ? `${formatShortDate(item.createdAt)} ${formatShortTime(item.createdAt)} • Sisa ${item.submittedGoodStock} • Rusak ${item.submittedDamagedStock}`
                        : `Dicatat pukul ${formatShortTime(item.createdAt)} • Sisa ${item.submittedGoodStock} • Rusak ${item.submittedDamagedStock}`}
                    </Text>
                    <SyncTag state={item.syncState} />

                    <View style={s.rowBetween}>
                      <Text style={s.meta}>Disetor / Seharusnya</Text>
                      <Text style={[s.amount, !cashCheck.isBalanced && { color: C.error }]}>
                        {formatRupiah(item.submittedCash)} / {formatRupiah(item.expectedCash)}
                      </Text>
                    </View>

                    {item.discrepancyNote ? (
                      <Text style={{ fontSize: 12, color: C.error, fontFamily: FontFamily.bodySemiBold }}>
                        Catatan: {item.discrepancyNote}
                      </Text>
                    ) : null}
                    {isOwner && (
                      <Text style={s.verifyHint}>
                        {item.status === "PENDING"
                          ? "Ketuk untuk verifikasi setoran"
                          : "Ketuk untuk ubah / koreksi verifikasi"}
                      </Text>
                    )}
                  </View>
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>Belum ada riwayat setoran.</Text>
            </View>
          }
        />
      </SheetBody>

      {/* Modal Verifikasi Setoran sesuai wireframes/owner/verifikasi_setoran */}
      <FormSheetModal visible={Boolean(verifyTarget)} onClose={() => setVerifyTarget(null)}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>Verifikasi Setoran</Text>
          {verifyTarget && (
            <>
              <Text style={s.meta}>
                {salesMap.get(verifyTarget.salesId) ?? "Sales"} • {formatShortDate(verifyTarget.createdAt)}
              </Text>

              <View style={s.compareCard}>
                <Text style={s.compareTitle}>Uang Setoran</Text>
                <View style={s.twoCol}>
                  <View style={s.compareBox}>
                    <Text style={s.compareSub}>Catatan Aplikasi</Text>
                    <Text style={s.compareVal}>{formatRupiah(verifyTarget.expectedCash)}</Text>
                  </View>
                  <View
                    style={[
                      s.compareBox,
                      verifyTarget.submittedCash !== verifyTarget.expectedCash
                        ? { backgroundColor: C.errorBg }
                        : { backgroundColor: C.successBg },
                    ]}
                  >
                    <Text style={s.compareSub}>Uang Diterima</Text>
                    <Text
                      style={[
                        s.compareVal,
                        verifyTarget.submittedCash !== verifyTarget.expectedCash
                          ? { color: C.error }
                          : { color: C.success },
                      ]}
                    >
                      {formatRupiah(verifyTarget.submittedCash)}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={s.compareCard}>
                <Text style={s.compareTitle}>Stok Sisa &amp; Rusak</Text>
                <View style={s.twoCol}>
                  <View style={s.compareBox}>
                    <Text style={s.compareSub}>Sisa Layak</Text>
                    <Text style={s.compareVal}>
                      {verifyTarget.submittedGoodStock} / {verifyTarget.expectedGoodStock} btl
                    </Text>
                  </View>
                  <View style={s.compareBox}>
                    <Text style={s.compareSub}>Botol Rusak</Text>
                    <Text style={s.compareVal}>{verifyTarget.submittedDamagedStock} btl</Text>
                  </View>
                </View>
              </View>

              <Text style={s.label}>Catatan Selisih (wajib jika Catat Selisih)</Text>
              <TextInput
                style={s.input}
                value={discrepancyNote}
                onChangeText={setDiscrepancyNote}
                placeholder="Contoh: Uang kurang Rp10.000"
              />

              <View style={s.modalActions}>
                <Pressable
                  onPress={() => void handleOwnerVerify(false)}
                  disabled={submitting}
                  style={s.btnDanger}
                >
                  <Text style={s.btnDangerText}>Catat Selisih</Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleOwnerVerify(true)}
                  disabled={submitting}
                  style={s.btnSuccess}
                >
                  <Text style={s.btnPrimaryText}>Konfirmasi Setoran</Text>
                </Pressable>
              </View>
              <Pressable onPress={() => setVerifyTarget(null)} style={s.closeBtn}>
                <Text style={s.closeBtnText}>Batal</Text>
              </Pressable>
            </>
          )}
        </View>
      </FormSheetModal>

      {isOwner ? <OwnerBottomNav active="setoran" /> : <SalesBottomNav active="setoran" />}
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
  formCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  rekapRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rekapLabel: {
    flex: 1,
    fontSize: 13,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  rekapVal: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    fontVariant: ["tabular-nums"],
  },
  divider: {
    height: 1,
    backgroundColor: C.divider,
    marginVertical: 2,
  },
  label: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  input: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FontFamily.bodyRegular,
    color: C.onSurface,
  },
  twoCol: {
    flexDirection: "row",
    gap: 10,
  },
  btnPrimary: {
    backgroundColor: C.primary,
    borderRadius: 9999,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  btnPrimaryText: {
    color: C.onPrimary,
    fontFamily: FontFamily.headingBold,
    fontSize: 14,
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
  cardTitle: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  meta: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    fontVariant: ["tabular-nums"],
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  badgeText: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
  },
  amount: {
    fontSize: 14,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  verifyHint: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
    marginTop: 2,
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
  compareCard: {
    gap: 6,
  },
  compareTitle: {
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  compareBox: {
    flex: 1,
    backgroundColor: C.surface,
    borderRadius: 12,
    padding: 10,
    gap: 2,
  },
  compareSub: {
    fontSize: 11,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
  compareVal: {
    fontSize: 14,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6,
  },
  btnDanger: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 9999,
    backgroundColor: C.errorBg,
    borderWidth: 1,
    borderColor: C.error,
    alignItems: "center",
  },
  btnDangerText: {
    color: C.error,
    fontFamily: FontFamily.headingBold,
    fontSize: 13,
  },
  btnSuccess: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 9999,
    backgroundColor: C.primary,
    alignItems: "center",
  },
  closeBtn: {
    paddingVertical: 10,
    alignItems: "center",
  },
  closeBtnText: {
    color: C.muted,
    fontFamily: FontFamily.headingSemiBold,
  },
  breakdownBox: {
    backgroundColor: C.surface,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  whitePill: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.outline,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  whitePillText: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  redPill: {
    backgroundColor: C.error,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  redPillText: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
    color: C.onPrimary,
  },
});
