import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { useAuth } from "@/context/AuthContext";
import { calculateExpectedSettlement } from "@/services/calculationService";
import { canAccessOwnerFeature } from "@/services/domainRules";
import { fetchSalesInventory } from "@/services/inventoryService";
import {
  confirmSettlement,
  fetchSettlements,
  fetchUnsettledPayments,
  submitDailySettlement,
  subscribeSettlements,
} from "@/services/settlementService";
import { NotePayment, SalesInventory, Settlement } from "@/types/domain";

export default function SettlementsScreen() {
  const { user, profile } = useAuth();
  const isOwner = canAccessOwnerFeature(profile);

  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [unsettled, setUnsettled] = useState<NotePayment[]>([]);
  const [inventories, setInventories] = useState<SalesInventory[]>([]);
  const [loading, setLoading] = useState(true);

  const [cashInput, setCashInput] = useState("");
  const [goodInput, setGoodInput] = useState("");
  const [damagedInput, setDamagedInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [busy, setBusy] = useState(false);

  const userId = user?.id;
  const loadAll = useCallback(async () => {
    if (!userId) return;
    try {
      const list = await fetchSettlements(isOwner ? undefined : userId);
      setSettlements(list);
      if (!isOwner) {
        const [pay, inv] = await Promise.all([
          fetchUnsettledPayments(userId),
          fetchSalesInventory(userId),
        ]);
        setUnsettled(pay);
        setInventories(inv);
      }
    } catch (err: any) {
      Alert.alert("Gagal Memuat", err.message);
    } finally {
      setLoading(false);
    }
  }, [isOwner, userId]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
      return subscribeSettlements((updated) => setSettlements([...updated]));
    }, [loadAll])
  );

  const expected = useMemo(
    () => calculateExpectedSettlement(unsettled, inventories),
    [unsettled, inventories]
  );

  const handleSubmitSettlement = async () => {
    setBusy(true);
    try {
      await submitDailySettlement({
        submittedCash: Number(cashInput || expected.expectedCash),
        submittedGoodStock: Number(goodInput || expected.expectedGoodStock),
        submittedDamagedStock: Number(damagedInput || expected.expectedDamagedStock),
        discrepancyNote: noteInput,
        salesId: userId,
      });
      setCashInput("");
      setGoodInput("");
      setDamagedInput("");
      setNoteInput("");
      await loadAll();
      Alert.alert("Berhasil", "Setoran harian berhasil dikirim ke Owner.");
    } catch (err: any) {
      Alert.alert("Gagal Setor", err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (settlementId: string, isMatch: boolean) => {
    setBusy(true);
    try {
      await confirmSettlement({
        settlementId,
        isMatch,
        discrepancyNote: isMatch ? undefined : noteInput || "Selisih ditemukan saat pengecekan.",
      });
      await loadAll();
    } catch (err: any) {
      Alert.alert("Gagal Konfirmasi", err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color={AppTheme.colors.primary} />
      </View>
    );
  }

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={s.backText}>← Kembali</Text>
        </Pressable>
        <Text style={s.headerTitle}>Setoran Harian</Text>
        <View style={{ width: 60 }} />
      </View>

      <FlatList
        data={settlements}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.list}
        ListHeaderComponent={
          !isOwner ? (
            <View style={s.box}>
              <Text style={s.boxTitle}>Ringkasan Belum Disetor</Text>
              <Text style={s.meta}>
                Tagihan Setoran Owner: Rp{expected.expectedCash.toLocaleString("id-ID")} ({unsettled.length} pembayaran)
              </Text>
              <Text style={s.meta}>
                Bagian Sales: Rp{expected.expectedSalesMargin.toLocaleString("id-ID")}
              </Text>
              <Text style={s.meta}>
                Stok Layak: {expected.expectedGoodStock} btl • Rusak: {expected.expectedDamagedStock} btl
              </Text>

              <TextInput
                style={s.input}
                keyboardType="number-pad"
                value={cashInput}
                onChangeText={setCashInput}
                placeholder={`Uang disetor (default: ${expected.expectedCash})`}
              />
              <View style={s.row}>
                <TextInput
                  style={[s.input, s.half]}
                  keyboardType="number-pad"
                  value={goodInput}
                  onChangeText={setGoodInput}
                  placeholder={`Sisa layak (${expected.expectedGoodStock})`}
                />
                <TextInput
                  style={[s.input, s.half]}
                  keyboardType="number-pad"
                  value={damagedInput}
                  onChangeText={setDamagedInput}
                  placeholder={`Rusak (${expected.expectedDamagedStock})`}
                />
              </View>
              <TextInput
                style={s.input}
                value={noteInput}
                onChangeText={setNoteInput}
                placeholder="Catatan selisih (opsional)..."
              />
              <Pressable style={s.btnPrimary} onPress={handleSubmitSettlement} disabled={busy}>
                <Text style={s.btnText}>{busy ? "Mengirim..." : "Kirim Setoran Harian"}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={s.box}>
              <Text style={s.boxTitle}>Catatan Konfirmasi Owner</Text>
              <TextInput
                style={s.input}
                value={noteInput}
                onChangeText={setNoteInput}
                placeholder="Catatan jika ada selisih uang/barang..."
              />
            </View>
          )
        }
        renderItem={({ item }) => (
          <View style={s.card}>
            <View style={s.rowBetween}>
              <Text style={s.cardTitle}>{item.settlementDate}</Text>
              <Text style={s.statusBadge}>{item.status}</Text>
            </View>
            <Text style={s.meta}>
              Setoran: Rp{item.submittedCash.toLocaleString("id-ID")} / Seharusnya: Rp{item.expectedCash.toLocaleString("id-ID")}
            </Text>
            <Text style={s.meta}>
              Stok Layak: {item.submittedGoodStock} / {item.expectedGoodStock} • Rusak: {item.submittedDamagedStock}
            </Text>
            {item.discrepancyNote && <Text style={s.noteText}>Catatan: {item.discrepancyNote}</Text>}

            {isOwner && item.status === "PENDING" && (
              <View style={[s.row, { marginTop: 8 }]}>
                <Pressable style={s.btnGreen} onPress={() => handleConfirm(item.id, true)} disabled={busy}>
                  <Text style={s.btnText}>Cocok</Text>
                </Pressable>
                <Pressable style={s.btnRed} onPress={() => handleConfirm(item.id, false)} disabled={busy}>
                  <Text style={s.btnText}>Catat Selisih</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8F6F1" },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    backgroundColor: "#3D1700",
  },
  backText: { color: "#FFF", fontWeight: "700" },
  headerTitle: { color: "#FFF", fontWeight: "800", fontSize: 16 },
  list: { padding: 14, paddingBottom: 36 },
  box: { backgroundColor: "#FFF", padding: 14, borderRadius: 12, marginBottom: 12, gap: 8 },
  boxTitle: { fontWeight: "800", color: "#3D1700", fontSize: 15 },
  meta: { fontSize: 12, color: "#5C4B40" },
  input: { backgroundColor: "#FFF", borderWidth: 1, borderColor: "#DDD", borderRadius: 8, padding: 10 },
  row: { flexDirection: "row", gap: 8 },
  half: { flex: 1 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  btnPrimary: { backgroundColor: "#3D1700", padding: 12, borderRadius: 8, alignItems: "center" },
  btnGreen: { flex: 1, backgroundColor: "#1E7D44", padding: 10, borderRadius: 8, alignItems: "center" },
  btnRed: { flex: 1, backgroundColor: "#B42318", padding: 10, borderRadius: 8, alignItems: "center" },
  btnText: { color: "#FFF", fontWeight: "800", fontSize: 12 },
  card: { backgroundColor: "#FFF", padding: 12, borderRadius: 10, marginBottom: 10, gap: 4 },
  cardTitle: { fontWeight: "800", color: "#3D1700" },
  statusBadge: { fontWeight: "800", fontSize: 11, color: "#C87D20" },
  noteText: { fontSize: 12, color: "#B42318", fontWeight: "600" },
});
