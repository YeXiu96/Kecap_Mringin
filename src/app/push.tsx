import * as Clipboard from "expo-clipboard";
import * as Device from "expo-device";
import { isRunningInExpoGo } from "expo";
import React, { useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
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
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.title}>Token Push Perangkat</Text>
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

      <View style={s.steps}>
        <Text style={s.stepsTitle}>Alur pendaftaran</Text>
        <Text style={s.step}>1. Cek perangkat fisik (Device.isDevice)</Text>
        <Text style={s.step}>2. Buat saluran notifikasi Android</Text>
        <Text style={s.step}>3. Minta izin notifikasi</Text>
        <Text style={s.step}>4. Ambil token dengan projectId (getExpoPushTokenAsync)</Text>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fef3c7" },
  content: { padding: 20, paddingBottom: 40, gap: 14 },
  title: { fontSize: 22, fontWeight: "800", color: "#451a03" },
  subtitle: { fontSize: 13, color: "#78350f", marginTop: -8 },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 16, gap: 8, elevation: 2 },
  label: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8, color: "#92400e" },
  info: { fontSize: 13, color: "#374151" },
  tokenBox: {
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
    fontSize: 12,
    color: "#111827",
    backgroundColor: "#fffbeb",
    padding: 10,
    borderRadius: 8,
  },
  copyBtn: { backgroundColor: "#fde68a", paddingVertical: 9, borderRadius: 8, alignItems: "center" },
  copyText: { color: "#78350f", fontWeight: "700" },
  error: { color: "#b91c1c", fontWeight: "600", fontSize: 13 },
  primaryBtn: { backgroundColor: "#78350f", paddingVertical: 14, borderRadius: 10, alignItems: "center" },
  primaryText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  steps: { gap: 4, paddingHorizontal: 4 },
  stepsTitle: { fontWeight: "700", color: "#451a03" },
  step: { fontSize: 12, color: "#78350f" },
});