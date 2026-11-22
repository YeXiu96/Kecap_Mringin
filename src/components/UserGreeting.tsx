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
import { useAuth } from "@/context/AuthContext";

export function UserGreeting() {
  const { user, lastEvent, signOut } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  const fullName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.callsign as string | undefined) ||
    user?.email?.split("@")[0] ||
    "Pelanggan";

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
      <View style={s.infoCol}>
        <Text style={s.hello}>Halo, {fullName} 👋</Text>
        <Text style={s.email}>{user?.email || "Sesi Tamu"}</Text>
        {lastEvent && <Text style={s.event}>● Status Sesi: {lastEvent}</Text>}
      </View>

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
          <ActivityIndicator size="small" color="#991b1b" />
        ) : (
          <Text style={s.logoutText}>Keluar</Text>
        )}
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: "#fde68a",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  infoCol: {
    flex: 1,
    marginRight: 10,
  },
  hello: {
    fontSize: 15,
    fontWeight: "700",
    color: "#451a03",
  },
  email: {
    fontSize: 12,
    color: "#78350f",
    marginTop: 2,
  },
  event: {
    fontSize: 10,
    color: "#16a34a",
    marginTop: 3,
    fontWeight: "600",
  },
  logoutBtn: {
    backgroundColor: "#fee2e2",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#fca5a5",
  },
  logoutBtnPressed: {
    backgroundColor: "#fecaca",
  },
  logoutBtnDisabled: {
    opacity: 0.6,
  },
  logoutText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#991b1b",
  },
});
