import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { useAuth } from "@/context/AuthContext";
import { canAccessOwnerFeature } from "@/services/domainRules";
import { fetchActiveSalesAccounts, fetchStores } from "@/services/inventoryService";
import { fetchNotes, NoteWithItems } from "@/services/noteService";
import { handoverNoteAssignment } from "@/services/settlementService";
import { Profile, Store } from "@/types/domain";

export default function OwnerHandoverScreen() {
  const { profile } = useAuth();
  const [notes, setNotes] = useState<NoteWithItems[]>([]);
  const [salesList, setSalesList] = useState<Profile[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [targetSalesId, setTargetSalesId] = useState("");
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [n, sl, st] = await Promise.all([
        fetchNotes(),
        fetchActiveSalesAccounts(),
        fetchStores(),
      ]);
      setNotes(n.filter((entry) => entry.note.noteType === "CONSIGNMENT" && entry.note.lifecycleStatus === "ACTIVE"));
      const activeSales = sl.filter((s) => s.isActive);
      setSalesList(activeSales);
      setStores(st);
      if (activeSales.length > 0 && !targetSalesId) setTargetSalesId(activeSales[0].id);
    } catch (err: any) {
      Alert.alert("Gagal Memuat", err.message);
    } finally {
      setLoading(false);
    }
  }, [targetSalesId]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const storeMap = useMemo(() => new Map(stores.map((s) => [s.id, s.name])), [stores]);
  const salesMap = useMemo(() => new Map(salesList.map((s) => [s.id, s.fullName])), [salesList]);

  if (!canAccessOwnerFeature(profile)) {
    return (
      <View style={s.center}>
        <Text style={s.title}>Akses Khusus Owner</Text>
      </View>
    );
  }

  const handleHandover = async (noteId: string) => {
    if (!targetSalesId) {
      Alert.alert("Validasi", "Pilih sales pengganti terlebih dahulu.");
      return;
    }
    try {
      await handoverNoteAssignment(noteId, targetSalesId);
      await loadData();
      Alert.alert("Berhasil", "Tugas tagih berhasil dipindahkan.");
    } catch (err: any) {
      Alert.alert("Gagal Pindah Tugas", err.message);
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
        <Text style={s.headerTitle}>Pindah Tugas Tagih</Text>
        <View style={{ width: 60 }} />
      </View>

      <FlatList
        data={notes}
        keyExtractor={(item) => item.note.id}
        contentContainerStyle={s.list}
        ListHeaderComponent={
          <View style={s.box}>
            <Text style={s.boxTitle}>Pilih Sales Pengganti</Text>
            <View style={s.pills}>
              {salesList.map((sl) => (
                <Pressable
                  key={sl.id}
                  style={[s.pill, targetSalesId === sl.id && s.pillActive]}
                  onPress={() => setTargetSalesId(sl.id)}
                >
                  <Text style={[s.pillText, targetSalesId === sl.id && s.pillTextActive]}>
                    {sl.fullName}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={<Text style={s.empty}>Tidak ada nota merah aktif.</Text>}
        renderItem={({ item }) => (
          <View style={s.card}>
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>{storeMap.get(item.note.storeId) || "Toko"}</Text>
              <Text style={s.meta}>
                Penagih saat ini: {salesMap.get(item.note.assignedSalesId) || item.note.assignedSalesId}
              </Text>
            </View>
            <Pressable style={s.btn} onPress={() => handleHandover(item.note.id)}>
              <Text style={s.btnText}>Pindahkan</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8F6F1" },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  title: { fontWeight: "800", fontSize: 16, color: "#3D1700" },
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
  box: { backgroundColor: "#FFF", padding: 12, borderRadius: 10, marginBottom: 12, gap: 8 },
  boxTitle: { fontWeight: "800", color: "#3D1700" },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: "#DDD" },
  pillActive: { backgroundColor: "#3D1700", borderColor: "#3D1700" },
  pillText: { fontWeight: "700", color: "#3D1700", fontSize: 12 },
  pillTextActive: { color: "#FFF" },
  empty: { textAlign: "center", marginTop: 24, color: "#7C7067" },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: "#FFF", padding: 12, borderRadius: 10, marginBottom: 8, gap: 10 },
  cardTitle: { fontWeight: "800", color: "#3D1700" },
  meta: { fontSize: 12, color: "#5C4B40", marginTop: 2 },
  btn: { backgroundColor: "#C87D20", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  btnText: { color: "#FFF", fontWeight: "800", fontSize: 12 },
});
