import React, { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { BlueHeader, OwnerBottomNav, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, formatShortDate, WireframeTheme } from "@/constants/theme";
import { fetchActiveSalesAccounts, setAccountActiveStatus } from "@/services/inventoryService";
import { Profile } from "@/types/domain";

const C = WireframeTheme.colors;

function notify(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

export default function OwnerSalesAccountsScreen() {
  const [accounts, setAccounts] = useState<Profile[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    try {
      const list = await fetchActiveSalesAccounts();
      setAccounts(list);
    } catch (err: any) {
      console.warn("Gagal memuat akun sales:", err?.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadAccounts();
    }, [loadAccounts])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadAccounts();
    } finally {
      setRefreshing(false);
    }
  };

  const toggleStatus = async (account: Profile, nextActive: boolean) => {
    setBusyId(account.id);
    try {
      await setAccountActiveStatus(account.id, nextActive);
      setAccounts((prev) =>
        prev.map((a) => (a.id === account.id ? { ...a, isActive: nextActive } : a))
      );
    } catch (err: any) {
      notify("Gagal Memperbarui Akun", err?.message || "Terjadi kesalahan.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title="Akun Sales"
        subtitle="Kelola akses sales lapangan"
        showBack
      />
      <SheetBody>
        <FlatList
          data={accounts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.listContent}
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
          renderItem={({ item }) => (
            <View style={s.card}>
              <View
                style={[
                  s.avatarCircle,
                  { backgroundColor: item.isActive ? C.successBg : C.primaryContainer },
                ]}
              >
                <AppIcon
                  name="person"
                  size={20}
                  color={item.isActive ? C.success : C.muted}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={s.nameRow}>
                  <Text style={s.name} numberOfLines={1}>
                    {item.fullName}
                  </Text>
                  <View style={[s.statusPill, item.isActive ? s.pillActive : s.pillInactive]}>
                    <Text style={[s.statusPillText, item.isActive ? s.textActive : s.textInactive]}>
                      {item.isActive ? "Aktif" : "Nonaktif"}
                    </Text>
                  </View>
                </View>
                <Text style={s.meta}>Terdaftar {formatShortDate(item.createdAt)}</Text>
              </View>
              <Pressable
                disabled={busyId === item.id}
                onPress={() => void toggleStatus(item, !item.isActive)}
                style={[
                  s.actionPill,
                  item.isActive ? s.deactivatePill : s.activatePill,
                  busyId === item.id && { opacity: 0.55 },
                ]}
              >
                <Text style={[s.actionPillText, item.isActive ? s.deactivateText : s.activateText]}>
                  {item.isActive ? "Nonaktifkan" : "Aktifkan"}
                </Text>
              </Pressable>
            </View>
          )}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>Belum ada akun sales yang mendaftar.</Text>
            </View>
          }
        />
      </SheetBody>
      <OwnerBottomNav active="lainnya" />
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  listContent: {
    padding: 16,
    gap: 12,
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
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  name: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    flexShrink: 1,
  },
  meta: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 3,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  pillActive: {
    backgroundColor: C.success,
  },
  pillInactive: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
  },
  statusPillText: {
    fontSize: 10,
    fontFamily: FontFamily.headingBold,
  },
  textActive: {
    color: C.onPrimary,
  },
  textInactive: {
    color: C.muted,
  },
  actionPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9999,
  },
  deactivatePill: {
    backgroundColor: C.surface,
  },
  activatePill: {
    backgroundColor: C.primaryContainer,
  },
  actionPillText: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  deactivateText: {
    color: C.onSurface,
  },
  activateText: {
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
});
