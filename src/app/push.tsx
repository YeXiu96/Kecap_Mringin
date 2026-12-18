import * as Clipboard from "expo-clipboard";
import * as Device from "expo-device";
import { isRunningInExpoGo } from "expo";
import { router } from "expo-router";
import React, { useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ScreenShell } from "@/components/ScreenShell";
import { registerForPushNotificationsAsync } from "@/lib/notificationService";
import { showAppAlert } from "@/utils/haptics";

export default function PushTokenScreen() {
  const [expoPushToken, setExpoPushToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGetToken = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await registerForPushNotificationsAsync();
      setExpoPushToken(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mendapatkan token push.");
    } finally {
      setLoading(false);
    }
  };

  const copyToken = async () => {
    if (!expoPushToken) return;
    await Clipboard.setStringAsync(expoPushToken);
    showAppAlert("Tersalin", "Token sudah disalin. Tempel di expo.dev/notifications atau layar Uji Push.");
  };

  const runtime = isRunningInExpoGo() ? "Expo Go" : "Development/Standalone Build";

  return (
    <ScreenShell>
      <ScrollView style={s.screen} contentContainerStyle={s.content}>
        <Text style={s.subtitle}>
          Token ini adalah alamat unik HP kamu. Server butuh alamat ini untuk mengirim notifikasi jarak jauh.
        </Text>

      <View style={s.card}>
        <Text style={s.label}>STATUS PERANGKAT</Text>
        <Text style={s.info}>Platform: {Platform.OS} • {Device.isDevice ? "HP fisik" : "Emulator/Web"}</Text>
        <Text style={s.info}>Runtime: {runtime}</Text>
      </View>

      <View style={s.card}>
        <Text style={s.label}>EXPONENT PUSH TOKEN</Text>
        <Text style={s.tokenBox} selectable>
          {expoPushToken || "Belum ada token. Tekan tombol di bawah."}
        </Text>
        {expoPushToken ? (
          <Pressable style={s.copyBtn} onPress={copyToken}>
            <Text style={s.copyText}>Salin Token</Text>
          </Pressable>
        ) : null}
        {error && <Text style={s.error}>{error}</Text>}
      </View>

      <Pressable
        style={[s.primaryBtn, loading && { opacity: 0.6 }]}
        onPress={handleGetToken}
        disabled={loading}
      >
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>Daftarkan Perangkat</Text>}
      </Pressable>

      <Pressable
        style={s.testBtn}
        onPress={() =>
          router.push({
            pathname: "/push-test",
            params: expoPushToken ? { token: expoPushToken } : undefined,
          } as any)
        }
      >
        <Text style={s.testBtnText}>Buka Layar Uji Push Jarak Jauh →</Text>
      </Pressable>

      <View style={s.steps}>
        <Text style={s.stepsTitle}>Alur pendaftaran</Text>
        <Text style={s.step}>1. Cek perangkat fisik (Device.isDevice)</Text>
        <Text style={s.step}>2. Buat saluran notifikasi Android</Text>
        <Text style={s.step}>3. Minta izin notifikasi</Text>
        <Text style={s.step}>4. Ambil token dengan projectId (getExpoPushTokenAsync)</Text>
      </View>
      </ScrollView>
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F8F6F1" },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  subtitle: { fontSize: 13, color: "#6A625B", lineHeight: 19 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: "#E8E2D5",
    shadowColor: "#2A1805",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  label: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8, color: "#6A625B" },
  info: { fontSize: 13, color: "#1C1917", fontWeight: "600" },
  tokenBox: {
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
    fontSize: 12,
    color: "#1C1917",
    backgroundColor: "#FCFAF6",
    borderWidth: 1,
    borderColor: "#E8E2D5",
    padding: 12,
    borderRadius: 12,
  },
  copyBtn: {
    backgroundColor: "#F2ECE1",
    borderWidth: 1,
    borderColor: "#E8E2D5",
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
  },
  copyText: { color: "#2E1508", fontWeight: "800", fontSize: 13 },
  error: { color: "#E11D48", fontWeight: "700", fontSize: 13 },
  primaryBtn: { backgroundColor: "#2E1508", paddingVertical: 14, borderRadius: 14, alignItems: "center" },
  primaryText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  testBtn: { backgroundColor: "#C2410C", paddingVertical: 13, borderRadius: 14, alignItems: "center" },
  testBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  steps: {
    gap: 4,
    padding: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E8E2D5",
  },
  stepsTitle: { fontWeight: "800", color: "#2E1508", fontSize: 13, marginBottom: 2 },
  step: { fontSize: 12, color: "#6A625B", lineHeight: 18 },
});