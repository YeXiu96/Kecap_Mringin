import React, { useCallback, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import {
  BlueHeader,
  OwnerBottomNav,
  SalesBottomNav,
  ScreenFrame,
  SheetBody,
} from "@/components/wireframe-shell";
import { FontFamily, WireframeTheme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { getSyncStatus, subscribeSyncStatus, syncAll, SyncStatusSnapshot } from "@/services/syncService";

const C = WireframeTheme.colors;

export default function SettingsScreen() {
  const { profile, user, signOut } = useAuth();
  const userId = user?.id;
  const isOwner = profile?.role === "owner";

  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>({
    pendingOutbox: 0,
    failedOutbox: 0,
    pendingMedia: 0,
  });
  const [syncing, setSyncing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (userId) {
        void getSyncStatus(userId).then(setSyncStatus);
      }
      return subscribeSyncStatus(setSyncStatus);
    }, [userId])
  );

  const handleManualSync = async () => {
    if (!user?.id) return;
    setSyncing(true);
    try {
      await syncAll(user.id, { retryFailed: true });
    } finally {
      setSyncing(false);
    }
  };

  const handleLogout = () => {
    if (process.env.EXPO_OS === "web") {
      if (typeof window !== "undefined" && window.confirm("Keluar dari akun sekarang?")) {
        void signOut();
      }
    } else {
      Alert.alert("Keluar Akun", "Apakah Anda yakin ingin keluar?", [
        { text: "Batal", style: "cancel" },
        { text: "Keluar", style: "destructive", onPress: () => void signOut() },
      ]);
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title={isOwner ? "Pengaturan" : "Pengaturan Sales"}
        subtitle={`${isOwner ? "Akun Owner" : "Akun Sales"} • Nota Sales Mringin`}
        showBack={!isOwner}
      />
      <SheetBody>
        <ScrollView
          contentContainerStyle={s.content}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        >
          <View style={s.topGroup}>
            <View style={s.profileCard}>
              <View style={s.avatar}>
                <AppIcon name="person" size={24} color={C.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.name}>{profile?.fullName ?? "Pengguna"}</Text>
                <Text style={s.email}>{user?.email}</Text>
              </View>
              <View style={s.rolePill}>
                <Text style={s.roleText}>{isOwner ? "Owner" : "Sales"}</Text>
              </View>
            </View>

            {isOwner ? (
              <>
                <Pressable onPress={() => router.push("/owner/accounts")} style={s.menuCard}>
                  <View style={[s.iconCircle, { backgroundColor: C.primaryContainer }]}>
                    <AppIcon name="group" size={20} color={C.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.menuTitle}>Kelola Akun Sales</Text>
                    <Text style={s.menuSub}>Aktifkan atau nonaktifkan akses akun sales</Text>
                  </View>
                  <AppIcon name="chevron-right" size={20} color={C.muted} />
                </Pressable>

                <Pressable onPress={() => router.push("/owner/products?tab=riwayat")} style={s.menuCard}>
                  <View style={[s.iconCircle, { backgroundColor: C.warningBg }]}>
                    <AppIcon name="history" size={20} color={C.onWarning} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.menuTitle}>Riwayat Aktivitas Stok</Text>
                    <Text style={s.menuSub}>Pantau ambil &amp; kembali barang semua sales</Text>
                  </View>
                  <AppIcon name="chevron-right" size={20} color={C.muted} />
                </Pressable>
              </>
            ) : (
              <>
                <Pressable onPress={() => router.push("/sales/pickup")} style={s.menuCard}>
                  <View style={[s.iconCircle, { backgroundColor: C.warningBg }]}>
                    <AppIcon name="truck" size={20} color={C.onWarning} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.menuTitle}>Pickup &amp; Kembalikan Barang</Text>
                    <Text style={s.menuSub}>Ambil stok dari gudang atau kembalikan sisa</Text>
                  </View>
                  <AppIcon name="chevron-right" size={20} color={C.muted} />
                </Pressable>

                <Pressable onPress={() => router.push("/sales/stores")} style={s.menuCard}>
                  <View style={[s.iconCircle, { backgroundColor: C.primaryContainer }]}>
                    <AppIcon name="store" size={20} color={C.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.menuTitle}>Daftar Toko Tujuan</Text>
                    <Text style={s.menuSub}>Lihat dan tambah toko langganan</Text>
                  </View>
                  <AppIcon name="chevron-right" size={20} color={C.muted} />
                </Pressable>
              </>
            )}

            <View style={s.syncCard}>
              <View style={s.syncHeader}>
                <View style={[s.iconCircle, { backgroundColor: C.primaryContainer }]}>
                  <AppIcon name="sync" size={19} color={C.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.menuTitle}>Sinkronisasi Offline</Text>
                  <Text style={s.menuSub}>
                    Pending: {syncStatus.pendingOutbox} • Foto: {syncStatus.pendingMedia} • Gagal: {syncStatus.failedOutbox}
                  </Text>
                </View>
              </View>
              <Pressable onPress={() => void handleManualSync()} disabled={syncing} style={s.syncBtn}>
                <Text style={s.syncBtnText}>{syncing ? "Menyinkronkan..." : "Sinkronkan Sekarang"}</Text>
              </Pressable>
            </View>
          </View>

          <Pressable onPress={handleLogout} style={s.logoutBtn}>
            <Text style={s.logoutText}>Keluar</Text>
          </Pressable>
        </ScrollView>
      </SheetBody>
      {isOwner ? <OwnerBottomNav active="lainnya" /> : <SalesBottomNav active="beranda" />}
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: "space-between",
    padding: 16,
    paddingBottom: 24,
    gap: 20,
  },
  topGroup: {
    gap: 12,
  },
  profileCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.primaryContainer,
    justifyContent: "center",
    alignItems: "center",
  },
  name: {
    fontSize: 16,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  email: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 2,
  },
  rolePill: {
    backgroundColor: C.primaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
  },
  roleText: {
    color: C.primary,
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  menuCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
  },
  menuTitle: {
    fontSize: 14,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  menuSub: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 2,
  },
  syncCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 12,
  },
  syncHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  syncBtn: {
    backgroundColor: C.primaryContainer,
    paddingVertical: 11,
    borderRadius: 9999,
    alignItems: "center",
  },
  syncBtnText: {
    color: C.primary,
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
  },
  logoutBtn: {
    backgroundColor: C.error,
    borderRadius: 9999,
    paddingVertical: 15,
    alignItems: "center",
  },
  logoutText: {
    color: C.onPrimary,
    fontSize: 15,
    fontFamily: FontFamily.headingBold,
  },
});
