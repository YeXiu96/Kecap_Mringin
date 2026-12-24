import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { calculateRemainingConsignment } from "@/services/domainRules";
import { fetchStores } from "@/services/inventoryService";
import { fetchNotes, NoteWithItems, subscribeNotes } from "@/services/noteService";
import { Store } from "@/types/domain";

export default function NotesListScreen() {
  const [notes, setNotes] = useState<NoteWithItems[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [filter, setFilter] = useState<"ALL" | "RED" | "WHITE">("ALL");
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [n, st] = await Promise.all([fetchNotes(), fetchStores()]);
      setNotes(n);
      setStores(st);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
      return subscribeNotes((updated) => setNotes([...updated]));
    }, [loadData])
  );

  const storeMap = useMemo(() => new Map(stores.map((s) => [s.id, s.name])), [stores]);

  const filtered = useMemo(() => {
    if (filter === "ALL") return notes;
    return notes.filter((n) => n.note.colorStatus === filter);
  }, [notes, filter]);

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
        <Text style={s.headerTitle}>Daftar Tagihan & Nota</Text>
        <View style={{ width: 60 }} />
      </View>

      <View style={s.tabs}>
        {(["ALL", "RED", "WHITE"] as const).map((tab) => (
          <Pressable
            key={tab}
            style={[s.tab, filter === tab && s.tabActive]}
            onPress={() => setFilter(tab)}
          >
            <Text style={[s.tabText, filter === tab && s.tabTextActive]}>
              {tab === "ALL" ? "Semua" : tab === "RED" ? "Nota Merah (Titip)" : "Nota Putih (Lunas)"}
            </Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(entry) => entry.note.id}
        contentContainerStyle={s.list}
        ListEmptyComponent={<Text style={s.empty}>Belum ada nota tercatat.</Text>}
        renderItem={({ item }) => {
          const remaining = item.items.reduce(
            (sum, it) => sum + calculateRemainingConsignment(it),
            0
          );
          const isRed = item.note.colorStatus === "RED";
          return (
            <Pressable
              style={s.card}
              onPress={() => router.push(`/notes/${item.note.id}` as any)}
            >
              <View style={s.cardTop}>
                <Text style={s.storeName}>{storeMap.get(item.note.storeId) || "Toko"}</Text>
                <View style={[s.badge, isRed ? s.badgeRed : s.badgeWhite]}>
                  <Text style={[s.badgeText, isRed ? s.badgeTextRed : s.badgeTextWhite]}>
                    {isRed ? "MERAH" : "PUTIH"}
                  </Text>
                </View>
              </View>
              <Text style={s.meta}>
                {item.note.noteType === "UPFRONT" ? "Bayar di Awal" : "Titip Jual"} • Status: {item.note.lifecycleStatus}
              </Text>
              {remaining > 0 && (
                <Text style={s.remaining}>Sisa titipan: {remaining} botol</Text>
              )}
            </Pressable>
          );
        }}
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
  tabs: { flexDirection: "row", gap: 8, padding: 12 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: "#FFF", alignItems: "center" },
  tabActive: { backgroundColor: "#3D1700" },
  tabText: { fontSize: 11, fontWeight: "700", color: "#3D1700" },
  tabTextActive: { color: "#FFF" },
  list: { padding: 12, paddingBottom: 32 },
  empty: { textAlign: "center", marginTop: 32, color: "#7C7067" },
  card: { backgroundColor: "#FFF", padding: 14, borderRadius: 12, marginBottom: 10, gap: 4 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  storeName: { fontWeight: "800", color: "#3D1700", fontSize: 15 },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  badgeRed: { backgroundColor: "#FDECEC" },
  badgeWhite: { backgroundColor: "#EAF7EF" },
  badgeText: { fontSize: 11, fontWeight: "800" },
  badgeTextRed: { color: "#B42318" },
  badgeTextWhite: { color: "#1E7D44" },
  meta: { fontSize: 12, color: "#5C4B40" },
  remaining: { fontSize: 12, fontWeight: "700", color: "#B42318" },
});
