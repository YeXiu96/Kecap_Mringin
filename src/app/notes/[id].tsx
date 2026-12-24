import React, { useCallback, useState } from "react";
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
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { useAuth } from "@/context/AuthContext";
import { calculateRemainingConsignment, canAddNotePayment, canCancelNote } from "@/services/domainRules";
import { pickCompressedPhoto, uploadPhotoToStorage } from "@/services/mediaService";
import {
  fetchNoteDetail,
  NoteDetail,
  recordConsignmentPayment,
  recordReturn,
  withdrawConsignmentStock,
} from "@/services/noteService";
import { cancelNote } from "@/services/settlementService";

export default function NoteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, profile } = useAuth();
  const [detail, setDetail] = useState<NoteDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [qtyInput, setQtyInput] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState("");
  const [busy, setBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    try {
      const data = await fetchNoteDetail(id);
      setDetail(data);
    } catch (err: any) {
      Alert.alert("Gagal Memuat", err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void loadDetail();
    }, [loadDetail])
  );

  if (loading || !detail) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color={AppTheme.colors.primary} />
      </View>
    );
  }

  const allowPayment = canAddNotePayment(profile, detail.note);
  const allowCancel = canCancelNote(profile, detail.note, detail.payments.length > 0);

  const handleCancel = async () => {
    if (!returnReason.trim()) {
      Alert.alert("Validasi", "Isi alasan pembatalan di kolom alasan terlebih dahulu.");
      return;
    }
    setBusy(true);
    try {
      await cancelNote(detail.note.id, returnReason);
      await loadDetail();
      Alert.alert("Berhasil", "Nota berhasil dibatalkan.");
    } catch (err: any) {
      Alert.alert("Gagal Batal", err.message);
    } finally {
      setBusy(false);
    }
  };

  const getItemQty = (itemId: string) => Number(qtyInput[itemId] || "0");

  const handlePay = async (itemId: string) => {
    const qty = getItemQty(itemId);
    if (!qty || qty <= 0) {
      Alert.alert("Validasi", "Masukkan jumlah botol yang dibayar.");
      return;
    }
    setBusy(true);
    try {
      await recordConsignmentPayment({ noteId: detail.note.id, noteItemId: itemId, qtyPaid: qty });
      await loadDetail();
      Alert.alert("Berhasil", `Pembayaran ${qty} botol tercatat.`);
    } catch (err: any) {
      Alert.alert("Gagal Bayar", err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async (itemId: string) => {
    const qty = getItemQty(itemId);
    if (!qty || qty <= 0) {
      Alert.alert("Validasi", "Masukkan jumlah botol yang ditarik.");
      return;
    }
    setBusy(true);
    try {
      await withdrawConsignmentStock({
        noteId: detail.note.id,
        noteItemId: itemId,
        qty,
        salesId: user?.id,
      });
      await loadDetail();
      Alert.alert("Berhasil", `${qty} botol ditarik kembali ke stok sales.`);
    } catch (err: any) {
      Alert.alert("Gagal Tarik", err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReturn = async (itemId: string) => {
    const qty = getItemQty(itemId);
    if (!qty || qty <= 0) {
      Alert.alert("Validasi", "Masukkan jumlah botol yang diretur.");
      return;
    }
    if (!returnReason.trim()) {
      Alert.alert("Validasi", "Isi alasan retur terlebih dahulu.");
      return;
    }
    setBusy(true);
    try {
      const localUri = await pickCompressedPhoto(false);
      let photoPath: string | undefined;
      if (localUri) {
        photoPath = await uploadPhotoToStorage(localUri, "returns", `${Date.now()}`);
      }
      await recordReturn({
        noteId: detail.note.id,
        noteItemId: itemId,
        qty,
        reason: returnReason,
        photoPath,
        salesId: user?.id,
      });
      setReturnReason("");
      await loadDetail();
      Alert.alert("Berhasil", `Retur ${qty} botol dicatat.`);
    } catch (err: any) {
      Alert.alert("Gagal Retur", err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={s.backText}>← Kembali</Text>
        </Pressable>
        <Text style={s.headerTitle}>Detail Nota ({detail.note.colorStatus})</Text>
        <View style={{ width: 60 }} />
      </View>

      <FlatList
        data={detail.items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.list}
        ListHeaderComponent={
          <View style={s.infoBox}>
            <Text style={s.infoTitle}>
              {detail.note.noteType === "UPFRONT" ? "Bayar di Awal (Putih)" : "Titip Jual"} • {detail.note.lifecycleStatus}
            </Text>
            <TextInput
              style={s.input}
              value={returnReason}
              onChangeText={setReturnReason}
              placeholder="Alasan retur atau pembatalan nota..."
            />
            {allowCancel && (
              <Pressable style={s.btnRed} onPress={handleCancel} disabled={busy}>
                <Text style={s.btnText}>Batalkan Nota</Text>
              </Pressable>
            )}
          </View>
        }
        renderItem={({ item }) => {
          const remaining = calculateRemainingConsignment(item);
          return (
            <View style={s.card}>
              <Text style={s.itemTitle}>{item.productNameSnapshot}</Text>
              <Text style={s.itemMeta}>
                Awal: {item.qtyInitial} • Dibayar: {item.qtyPaid} • Ditarik: {item.qtyWithdrawn} • Rusak: {item.qtyDamaged}
              </Text>
              <Text style={s.itemMeta}>
                Harga Toko: Rp{item.storePriceSnapshot.toLocaleString("id-ID")} • Sisa Titipan: {remaining} btl
              </Text>

              {detail.note.lifecycleStatus !== "CANCELLED" && (
                <>
                  <TextInput
                    style={s.input}
                    keyboardType="number-pad"
                    value={qtyInput[item.id] ?? ""}
                    onChangeText={(val) => setQtyInput((p) => ({ ...p, [item.id]: val }))}
                    placeholder="Jumlah botol (bayar / tarik / retur)"
                  />
                  <View style={s.actions}>
                    {allowPayment && remaining > 0 && (
                      <>
                        <Pressable style={s.btnGreen} onPress={() => handlePay(item.id)} disabled={busy}>
                          <Text style={s.btnText}>Bayar</Text>
                        </Pressable>
                        <Pressable style={s.btnAmber} onPress={() => handleWithdraw(item.id)} disabled={busy}>
                          <Text style={s.btnText}>Tarik</Text>
                        </Pressable>
                      </>
                    )}
                    <Pressable style={s.btnRed} onPress={() => handleReturn(item.id)} disabled={busy}>
                      <Text style={s.btnText}>Retur</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          );
        }}
        ListFooterComponent={
          <View style={s.historyBox}>
            <Text style={s.sectionTitle}>Riwayat Pembayaran ({detail.payments.length})</Text>
            {detail.payments.map((p) => (
              <Text key={p.id} style={s.historyRow}>
                • {p.qtyPaid} btl — Rp{p.amountReceived.toLocaleString("id-ID")} (Setoran: Rp{p.factoryAmount.toLocaleString("id-ID")})
              </Text>
            ))}

            <Text style={[s.sectionTitle, { marginTop: 12 }]}>Riwayat Retur ({detail.returns.length})</Text>
            {detail.returns.map((r) => (
              <Text key={r.id} style={s.historyRow}>
                • {r.qty} btl ({r.resolution}) — {r.reason}
              </Text>
            ))}
          </View>
        }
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
  backText: { color: "#FFFFFF", fontWeight: "700" },
  headerTitle: { color: "#FFFFFF", fontWeight: "800", fontSize: 16 },
  list: { padding: 14, paddingBottom: 40 },
  infoBox: { backgroundColor: "#FFF", padding: 12, borderRadius: 10, marginBottom: 10, gap: 8 },
  infoTitle: { fontWeight: "800", color: "#3D1700" },
  input: { backgroundColor: "#FFF", borderWidth: 1, borderColor: "#DDD", borderRadius: 8, padding: 8, marginTop: 6 },
  card: { backgroundColor: "#FFF", padding: 12, borderRadius: 10, marginBottom: 10, gap: 4 },
  itemTitle: { fontWeight: "800", color: "#3D1700", fontSize: 15 },
  itemMeta: { fontSize: 12, color: "#5C4B40" },
  actions: { flexDirection: "row", gap: 8, marginTop: 8 },
  btnGreen: { flex: 1, backgroundColor: "#1E7D44", padding: 10, borderRadius: 8, alignItems: "center" },
  btnAmber: { flex: 1, backgroundColor: "#C87D20", padding: 10, borderRadius: 8, alignItems: "center" },
  btnRed: { flex: 1, backgroundColor: "#B42318", padding: 10, borderRadius: 8, alignItems: "center" },
  btnText: { color: "#FFF", fontWeight: "800", fontSize: 12 },
  historyBox: { backgroundColor: "#FFF", padding: 12, borderRadius: 10, marginTop: 8, gap: 4 },
  sectionTitle: { fontWeight: "800", color: "#3D1700", fontSize: 14 },
  historyRow: { fontSize: 12, color: "#5C4B40" },
});
