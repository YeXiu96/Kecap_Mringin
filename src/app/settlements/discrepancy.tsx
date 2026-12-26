import { AppIcon } from "@/components/app-icon";
import { BlueHeader, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, formatRupiah, formatShortDate, WireframeTheme } from "@/constants/theme";
import { fetchActiveSalesAccounts, getCachedSalesAccounts } from "@/services/inventoryService";
import { confirmSettlement, fetchSettlements, getCachedSettlements } from "@/services/settlementService";
import { Profile, Settlement } from "@/types/domain";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

export default function RecordDiscrepancyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cachedInit = getCachedSettlements().find((s) => s.id === id) ?? null;
  const [settlement, setSettlement] = useState<Settlement | null>(cachedInit);
  const [salesAccounts, setSalesAccounts] = useState<Profile[]>(() => getCachedSalesAccounts());
  const [loading, setLoading] = useState(!cachedInit);

  const [receivedCash, setReceivedCash] = useState(cachedInit ? String(cachedInit.submittedCash) : "0");
  const [receivedGood, setReceivedGood] = useState(cachedInit ? cachedInit.submittedGoodStock : 0);
  const [receivedDamaged, setReceivedDamaged] = useState(cachedInit ? cachedInit.submittedDamagedStock : 0);
  const [note, setNote] = useState(cachedInit?.discrepancyNote ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const scrollRef = useRef<any>(null);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const s1 = Keyboard.addListener(showEvent, (e) => setKeyboardHeight(e.endCoordinates.height));
    const s2 = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [list, accounts] = await Promise.all([
        fetchSettlements(),
        fetchActiveSalesAccounts(),
      ]);
      const found = list.find((s) => s.id === id) ?? null;
      setSettlement(found);
      setSalesAccounts(accounts);
      if (found) {
        setReceivedCash(String(found.submittedCash));
        setReceivedGood(found.submittedGoodStock);
        setReceivedDamaged(found.submittedDamagedStock);
        setNote(found.discrepancyNote ?? "");
      }
    } catch (err: any) {
      console.warn("Gagal memuat form selisih:", err?.message);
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

  if (loading || !settlement) {
    return (
      <ScreenFrame>
        <BlueHeader title="Catat Selisih" showBack />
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

  const cashVal = Math.max(0, Number(receivedCash.replace(/[^0-9]/g, "")) || 0);
  const cashDiff = cashVal - settlement.expectedCash;
  const goodDiff = receivedGood - settlement.expectedGoodStock;
  const damagedDiff = receivedDamaged - settlement.submittedDamagedStock;

  const handleSave = async () => {
    const allMatch = cashDiff === 0 && goodDiff === 0 && damagedDiff === 0;
    const summaryParts: string[] = [];
    if (cashDiff !== 0) {
      summaryParts.push(`Uang diterima ${formatRupiah(cashVal)} (selisih ${cashDiff < 0 ? "-" : "+"}${formatRupiah(Math.abs(cashDiff))})`);
    }
    if (goodDiff !== 0) {
      summaryParts.push(`Barang sisa diterima ${receivedGood} btl (selisih ${goodDiff} btl)`);
    }
    if (damagedDiff !== 0) {
      summaryParts.push(`Rusak diterima ${receivedDamaged} btl (selisih ${damagedDiff} btl)`);
    }
    const finalNote = [note.trim(), summaryParts.join("; ")].filter(Boolean).join(" — ");

    if (!allMatch && !finalNote) {
      showMsg("Validasi", "Isi catatan selisih atau ubah angka uang/barang yang diterima.");
      return;
    }

    setSubmitting(true);
    try {
      await confirmSettlement({
        settlementId: settlement.id,
        isMatch: allMatch,
        discrepancyNote: allMatch ? undefined : finalNote,
        submittedCash: cashVal,
        submittedGoodStock: receivedGood,
        submittedDamagedStock: receivedDamaged,
      });
      showMsg(
        "Berhasil",
        allMatch ? "Angka sudah cocok, setoran dikonfirmasi." : "Selisih setoran berhasil dicatat."
      );
      router.replace("/settlements" as any);
    } catch (err: any) {
      showMsg("Gagal Menyimpan", err?.message || "Terjadi kesalahan.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title="Catat Selisih"
        subtitle={`${salesName} • ${formatShortDate(settlement.createdAt)}`}
        showBack
      />
      <SheetBody>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[s.body, { paddingBottom: keyboardHeight > 0 ? keyboardHeight + 24 : 32 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Uang Diterima */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <View style={s.titleRow}>
                <View style={[s.iconBox, { backgroundColor: C.primaryContainer }]}>
                  <AppIcon name="wallet" size={18} color={C.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Uang Diterima</Text>
                  <Text style={s.sub}>Catatan aplikasi: {formatRupiah(settlement.expectedCash)}</Text>
                </View>
              </View>
              <View style={[s.badge, cashDiff === 0 ? s.badgeSuccess : s.badgeError]}>
                <Text style={s.badgeText}>
                  {cashDiff === 0
                    ? "Cocok"
                    : `Selisih ${cashDiff < 0 ? "-" : "+"}${formatRupiah(Math.abs(cashDiff))}`}
                </Text>
              </View>
            </View>

            <View style={s.cashRow}>
              <View style={s.cashInputWrap}>
                <Text style={s.rpPrefix}>Rp</Text>
                <TextInput
                  style={s.cashInput}
                  value={receivedCash}
                  onChangeText={setReceivedCash}
                  keyboardType="numeric"
                />
              </View>
              <Pressable
                onPress={() => setReceivedCash(String(settlement.expectedCash))}
                style={s.matchBtn}
              >
                <Text style={s.matchBtnText}>Sesuai</Text>
              </Pressable>
            </View>
          </View>

          {/* Barang Diterima */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <View style={s.titleRow}>
                <View style={[s.iconBox, { backgroundColor: C.warningBg }]}>
                  <AppIcon name="inventory" size={18} color={C.onWarning} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Barang Diterima</Text>
                  <Text style={s.sub}>Catatan aplikasi: {settlement.expectedGoodStock} botol</Text>
                </View>
              </View>
              <View style={[s.badge, goodDiff === 0 ? s.badgeSuccess : s.badgeError]}>
                <Text style={s.badgeText}>
                  {goodDiff === 0 ? "Cocok" : `Selisih ${goodDiff} botol`}
                </Text>
              </View>
            </View>
            <View style={s.stepperRow}>
              <Pressable onPress={() => setReceivedGood((v) => Math.max(0, v - 1))} style={s.stepBtn}>
                <Text style={s.stepSign}>−</Text>
              </Pressable>
              <Text style={s.stepValue}>{receivedGood}</Text>
              <Pressable onPress={() => setReceivedGood((v) => v + 1)} style={s.stepBtn}>
                <Text style={s.stepSign}>+</Text>
              </Pressable>
            </View>
          </View>

          {/* Botol Rusak / Retur */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <View style={s.titleRow}>
                <View style={[s.iconBox, { backgroundColor: C.successBg }]}>
                  <AppIcon name="photo" size={18} color={C.success} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Botol Rusak / Retur</Text>
                  <Text style={s.sub}>Catatan aplikasi: {settlement.submittedDamagedStock} botol</Text>
                </View>
              </View>
              <View style={[s.badge, damagedDiff === 0 ? s.badgeSuccess : s.badgeError]}>
                <Text style={s.badgeText}>
                  {damagedDiff === 0 ? "Cocok" : `Selisih ${damagedDiff} botol`}
                </Text>
              </View>
            </View>
            <View style={s.stepperRow}>
              <Pressable onPress={() => setReceivedDamaged((v) => Math.max(0, v - 1))} style={s.stepBtn}>
                <Text style={s.stepSign}>−</Text>
              </Pressable>
              <Text style={s.stepValue}>{receivedDamaged}</Text>
              <Pressable onPress={() => setReceivedDamaged((v) => v + 1)} style={s.stepBtn}>
                <Text style={s.stepSign}>+</Text>
              </Pressable>
            </View>
          </View>

          {/* Catatan Singkat */}
          <View style={s.card}>
            <Text style={s.cardTitle}>Catatan Singkat (opsional)</Text>
            <TextInput
              style={s.noteInput}
              value={note}
              onChangeText={setNote}
              onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120)}
              placeholder="Contoh: 1 botol jatuh saat bongkar muat"
              placeholderTextColor={C.muted}
            />
          </View>

          <Pressable
            onPress={() => void handleSave()}
            disabled={submitting}
            style={s.submitBtn}
          >
            <Text style={s.submitBtnText}>
              {submitting ? "Menyimpan..." : "Simpan & Selesaikan Verifikasi"}
            </Text>
          </Pressable>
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
    gap: 10,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  iconBox: { width: 34, height: 34, borderRadius: 10, justifyContent: "center", alignItems: "center" },
  cardTitle: { fontSize: 14, fontFamily: FontFamily.headingExtraBold, color: C.onSurface },
  sub: { fontSize: 11, fontFamily: FontFamily.bodyRegular, color: C.muted },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 9999 },
  badgeSuccess: { backgroundColor: C.success },
  badgeError: { backgroundColor: C.error },
  badgeText: { color: C.onPrimary, fontSize: 11, fontFamily: FontFamily.headingBold },
  cashRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  cashInputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.surface,
    borderRadius: 9999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  rpPrefix: { fontSize: 14, fontFamily: FontFamily.headingBold, color: C.muted },
  cashInput: { flex: 1, fontSize: 16, fontFamily: FontFamily.headingExtraBold, color: C.onSurface },
  matchBtn: {
    backgroundColor: C.primaryContainer,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 9999,
  },
  matchBtnText: { color: C.primary, fontSize: 12, fontFamily: FontFamily.headingBold },
  stepperRow: {
    backgroundColor: C.surface,
    borderRadius: 9999,
    padding: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.outline,
    justifyContent: "center",
    alignItems: "center",
  },
  stepSign: { fontSize: 18, fontFamily: FontFamily.headingBold, color: C.primary },
  stepValue: { fontSize: 20, fontFamily: FontFamily.headingExtraBold, color: C.onSurface },
  noteInput: {
    backgroundColor: C.surface,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 13,
    fontFamily: FontFamily.bodyRegular,
    color: C.onSurface,
  },
  submitBtn: {
    backgroundColor: C.primary,
    borderRadius: 9999,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 4,
  },
  submitBtnText: { color: C.onPrimary, fontSize: 15, fontFamily: FontFamily.headingExtraBold },
});
