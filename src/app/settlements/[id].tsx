import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { BlueHeader, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, formatRupiah, formatShortDate, WireframeTheme } from "@/constants/theme";
import { fetchActiveSalesAccounts, getCachedSalesAccounts } from "@/services/inventoryService";
import { confirmSettlement, fetchSettlements, getCachedSettlements } from "@/services/settlementService";
import { Profile, Settlement } from "@/types/domain";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

export default function VerifySettlementScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [settlement, setSettlement] = useState<Settlement | null>(
    () => getCachedSettlements().find((s) => s.id === id) ?? null
  );
  const [salesAccounts, setSalesAccounts] = useState<Profile[]>(() => getCachedSalesAccounts());
  const [loading, setLoading] = useState(() => !getCachedSettlements().some((s) => s.id === id));
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [list, accounts] = await Promise.all([
        fetchSettlements(),
        fetchActiveSalesAccounts(),
      ]);
      setSettlement(list.find((s) => s.id === id) ?? null);
      setSalesAccounts(accounts);
    } catch (err: any) {
      console.warn("Gagal memuat verifikasi setoran:", err?.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const salesName = useMemo(() => {
    if (!settlement) return "Sales";
    return salesAccounts.find((a) => a.id === settlement.salesId)?.fullName ?? "Sales";
  }, [salesAccounts, settlement]);

  const handleConfirm = async () => {
    if (!settlement) return;
    setSubmitting(true);
    try {
      await confirmSettlement({ settlementId: settlement.id, isMatch: true });
      showMsg("Berhasil", "Setoran dikonfirmasi cocok.");
      router.back();
    } catch (err: any) {
      showMsg("Gagal Konfirmasi", err?.message || "Terjadi kesalahan.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !settlement) {
    return (
      <ScreenFrame>
        <BlueHeader title="Verifikasi Setoran" showBack />
        <SheetBody>
          <View style={s.center}>
            {loading ? (
              <ActivityIndicator size="large" color={C.primary} />
            ) : (
              <Text style={s.mutedText}>Data setoran tidak ditemukan.</Text>
            )}
          </View>
        </SheetBody>
      </ScreenFrame>
    );
  }

  const cashDiff = settlement.submittedCash - settlement.expectedCash;
  const stockDiff = settlement.submittedGoodStock - settlement.expectedGoodStock;
  const isCashMatch = cashDiff === 0;
  const isStockMatch = stockDiff === 0;
  const canConfirm = isCashMatch && isStockMatch && settlement.status !== "CONFIRMED";

  return (
    <ScreenFrame>
      <BlueHeader
        title="Verifikasi Setoran"
        subtitle={`${salesName} • ${formatShortDate(settlement.createdAt)}`}
        showBack
      />
      <SheetBody>
        <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
          {/* Uang Setoran */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <View style={s.titleRow}>
                <View style={[s.iconBox, { backgroundColor: C.errorBg }]}>
                  <AppIcon name="wallet" size={18} color={C.error} />
                </View>
                <Text style={s.cardTitle}>Uang Setoran</Text>
              </View>
              <View style={[s.badge, isCashMatch ? s.badgeSuccess : s.badgeError]}>
                <Text style={s.badgeText}>
                  {isCashMatch
                    ? "Cocok"
                    : `Selisih ${cashDiff < 0 ? "-" : "+"}${formatRupiah(Math.abs(cashDiff))}`}
                </Text>
              </View>
            </View>
            <View style={s.twoCol}>
              <View style={s.compareBox}>
                <Text style={s.compareLabel}>Catatan Aplikasi</Text>
                <Text style={s.compareVal}>{formatRupiah(settlement.expectedCash)}</Text>
              </View>
              <View style={[s.compareBox, !isCashMatch && s.compareBoxError]}>
                <Text style={s.compareLabel}>Uang Diterima</Text>
                <Text style={[s.compareVal, !isCashMatch && { color: C.error }]}>
                  {formatRupiah(settlement.submittedCash)}
                </Text>
              </View>
            </View>
          </View>

          {/* Botol Sisa Kembali */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <View style={s.titleRow}>
                <View style={[s.iconBox, { backgroundColor: C.warningBg }]}>
                  <AppIcon name="inventory" size={18} color={C.onWarning} />
                </View>
                <Text style={s.cardTitle}>Botol Sisa Kembali</Text>
              </View>
              <View style={[s.badge, isStockMatch ? s.badgeSuccess : s.badgeError]}>
                <Text style={s.badgeText}>
                  {isStockMatch ? "Cocok" : `Selisih ${stockDiff} botol`}
                </Text>
              </View>
            </View>
            <View style={s.twoCol}>
              <View style={s.compareBox}>
                <Text style={s.compareLabel}>Catatan Aplikasi</Text>
                <Text style={s.compareVal}>{settlement.expectedGoodStock} botol</Text>
              </View>
              <View style={[s.compareBox, !isStockMatch && s.compareBoxError]}>
                <Text style={s.compareLabel}>Barang Diterima</Text>
                <Text style={[s.compareVal, !isStockMatch && { color: C.error }]}>
                  {settlement.submittedGoodStock} botol
                </Text>
              </View>
            </View>
          </View>

          {/* Botol Rusak / Retur */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <View style={s.titleRow}>
                <View style={[s.iconBox, { backgroundColor: C.successBg }]}>
                  <AppIcon name="photo" size={18} color={C.success} />
                </View>
                <Text style={s.cardTitle}>Botol Rusak / Retur</Text>
              </View>
              <View style={[s.badge, s.badgeSuccess]}>
                <Text style={s.badgeText}>Cocok</Text>
              </View>
            </View>
            <View style={s.twoCol}>
              <View style={s.compareBox}>
                <Text style={s.compareLabel}>Catatan Aplikasi</Text>
                <Text style={s.compareVal}>{settlement.submittedDamagedStock} botol</Text>
              </View>
              <View style={s.compareBox}>
                <Text style={s.compareLabel}>Barang Diterima</Text>
                <Text style={[s.compareVal, { color: C.success }]}>
                  {settlement.submittedDamagedStock} botol
                </Text>
              </View>
            </View>
          </View>

          <View style={{ height: 12 }} />

          <Pressable
            onPress={() => router.push(`/settlements/discrepancy?id=${settlement.id}` as any)}
            disabled={submitting}
            style={s.primaryBtn}
          >
            <Text style={s.primaryBtnText}>Catat Selisih</Text>
          </Pressable>

          {canConfirm ? (
            <Pressable
              onPress={() => void handleConfirm()}
              disabled={submitting}
              style={s.outlineBtn}
            >
              <Text style={s.outlineBtnText}>
                {submitting ? "Memproses..." : "Konfirmasi Setoran"}
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </SheetBody>
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  mutedText: { color: C.muted, fontSize: 13, fontFamily: FontFamily.bodyRegular },
  body: { padding: 16, paddingBottom: 32, gap: 12 },
  card: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 12,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  iconBox: { width: 34, height: 34, borderRadius: 10, justifyContent: "center", alignItems: "center" },
  cardTitle: { fontSize: 15, fontFamily: FontFamily.headingExtraBold, color: C.onSurface, flexShrink: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 9999 },
  badgeSuccess: { backgroundColor: C.success },
  badgeError: { backgroundColor: C.error },
  badgeText: { color: C.onPrimary, fontSize: 11, fontFamily: FontFamily.headingBold },
  twoCol: { flexDirection: "row", gap: 10 },
  compareBox: { flex: 1, backgroundColor: C.surface, borderRadius: 12, padding: 12, gap: 4 },
  compareBoxError: { backgroundColor: C.errorBg },
  compareLabel: { fontSize: 11, fontFamily: FontFamily.bodyMedium, color: C.muted },
  compareVal: { fontSize: 16, fontFamily: FontFamily.headingExtraBold, color: C.onSurface },
  primaryBtn: { backgroundColor: C.primary, borderRadius: 9999, paddingVertical: 15, alignItems: "center" },
  primaryBtnText: { color: C.onPrimary, fontSize: 15, fontFamily: FontFamily.headingExtraBold },
  outlineBtn: {
    backgroundColor: C.card,
    borderRadius: 9999,
    paddingVertical: 15,
    alignItems: "center",
    borderWidth: 1,
    borderColor: C.outline,
  },
  outlineBtnText: { color: C.onSurface, fontSize: 15, fontFamily: FontFamily.headingExtraBold },
});
