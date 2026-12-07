import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AppTheme } from "@/constants/appTheme";
import { useAuth } from "@/context/AuthContext";

export function UserGreeting() {
  const { user, lastEvent, signOut } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  const fullName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.callsign as string | undefined) ||
    user?.email?.split("@")[0] ||
    "Pelanggan";

  const initial = fullName.charAt(0).toUpperCase();

  const handleSignOut = () => {
    const doLogout = async () => {
      try {
        setLoggingOut(true);
        await signOut();
      } catch (err: any) {
        if (Platform.OS === "web") {
          window.alert("Gagal keluar: " + (err.message || "Terjadi kesalahan"));
        } else {
          Alert.alert("Gagal Keluar", err.message || "Terjadi kesalahan");
        }
      } finally {
        setLoggingOut(false);
      }
    };

    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm("Apakah Anda yakin ingin keluar dari akun?")) {
        doLogout();
      }
    } else {
      Alert.alert("Konfirmasi Keluar", "Apakah Anda yakin ingin keluar dari akun?", [
        { text: "Batal", style: "cancel" },
        { text: "Keluar", style: "destructive", onPress: doLogout },
      ]);
    }
  };

  return (
    <View style={s.card}>
      {/* Avatar Circle */}
      <View style={s.avatar}>
        <Text style={s.avatarText}>{initial}</Text>
      </View>

      {/* Info Column */}
      <View style={s.infoCol}>
        <View style={s.nameRow}>
          <Text style={s.hello} numberOfLines={1}>
            {fullName}
          </Text>
          <View style={s.roleBadge}>
            <Text style={s.roleText}>Pelanggan</Text>
          </View>
        </View>

        <Text style={s.email} numberOfLines={1}>
          {user?.email || "Sesi Tamu"}
        </Text>

        <View style={s.statusRow}>
          <View style={s.statusDot} />
          <Text style={s.statusLabel}>
            {lastEvent ? `Status Sesi: ${lastEvent}` : "Sesi Terhubung"}
          </Text>
        </View>
      </View>

      {/* Logout Button */}
      <Pressable
        style={({ pressed }) => [
          s.logoutBtn,
          pressed && s.logoutBtnPressed,
          loggingOut && s.logoutBtnDisabled,
        ]}
        onPress={handleSignOut}
        disabled={loggingOut}
      >
        {loggingOut ? (
          <ActivityIndicator size="small" color={AppTheme.colors.danger} />
        ) : (
          <Text style={s.logoutText}>Keluar</Text>
        )}
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: AppTheme.colors.surface,
    borderRadius: AppTheme.radius.lg,
    padding: 14,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    ...AppTheme.shadows.sm,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: AppTheme.radius.pill,
    backgroundColor: AppTheme.colors.primary,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  avatarText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
  },
  infoCol: {
    flex: 1,
    marginRight: 10,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  hello: {
    fontSize: 15,
    fontWeight: "800",
    color: AppTheme.colors.textPrimary,
    maxWidth: "75%",
  },
  roleBadge: {
    backgroundColor: AppTheme.colors.accentLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: AppTheme.radius.xs,
  },
  roleText: {
    fontSize: 10,
    fontWeight: "800",
    color: AppTheme.colors.accent,
  },
  email: {
    fontSize: 12,
    color: AppTheme.colors.textSecondary,
    marginTop: 2,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: AppTheme.radius.pill,
    backgroundColor: AppTheme.colors.success,
  },
  statusLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: AppTheme.colors.success,
  },
  logoutBtn: {
    backgroundColor: AppTheme.colors.dangerBg,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: AppTheme.radius.sm,
    borderWidth: 1,
    borderColor: AppTheme.colors.dangerBorder,
  },
  logoutBtnPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.95 }],
  },
  logoutBtnDisabled: {
    opacity: 0.6,
  },
  logoutText: {
    fontSize: 12,
    fontWeight: "800",
    color: AppTheme.colors.danger,
  },
});
