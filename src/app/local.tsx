import * as Notifications from "expo-notifications";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ScreenShell } from "@/components/ScreenShell";
import {
  CHANNELS,
  ensureAndroidChannelsAsync,
  ensureNotificationPermissionAsync,
} from "@/lib/notificationService";
import { showAppAlert } from "@/utils/haptics";

const pad = (n: number) => n.toString().padStart(2, "0");

export default function LocalNotificationScreen() {
  const [lastScheduledId, setLastScheduledId] = useState<string | null>(null);
  const [scheduled, setScheduled] = useState<Notifications.NotificationRequest[]>([]);
  const [hour, setHour] = useState(8);
  const [minute, setMinute] = useState(0);

  const refreshScheduled = useCallback(async () => {
    if (Platform.OS === "web") return;
    const list = await Notifications.getAllScheduledNotificationsAsync();
    setScheduled(list);
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshScheduled();
    }, [refreshScheduled]),
  );

  const prepare = async (): Promise<boolean> => {
    if (Platform.OS === "web") {
      showAppAlert("Tidak Didukung", "Notifikasi lokal hanya berjalan di HP Android/iOS.");
      return false;
    }
    await ensureAndroidChannelsAsync();
    const granted = await ensureNotificationPermissionAsync();
    if (!granted) {
      showAppAlert("Izin Ditolak", "Aktifkan izin notifikasi untuk aplikasi ini di Pengaturan HP.");
    }
    return granted;
  };

  const sendInstant = async () => {
    if (!(await prepare())) return;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Pesanan Dikonfirmasi ✅",
        body: "Pesanan 3x Kecap Mringin Manis sedang dikemas gudang.",
        sound: true,
        data: { screen: "/details", productId: "1" },
      },
      trigger: { channelId: CHANNELS.pesanan },
    });
  };

  const scheduleDelayed = async () => {
    if (!(await prepare())) return;
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: "Stok Menipis ⚠️",
        body: "Kecap Mringin Asin tinggal sedikit. Ketuk untuk melihat produk.",
        sound: true,
        data: { screen: "/details", productId: "2" },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 10,
        repeats: false,
        channelId: CHANNELS.pesanan,
      },
    });
    setLastScheduledId(id);
    await refreshScheduled();
    showAppAlert("Terjadwal", "Notifikasi muncul 10 detik lagi. Coba keluar dari aplikasi.");
  };

  const scheduleDaily = async () => {
    if (!(await prepare())) return;
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: "Waktunya Setor Bon 🧾",
        body: "Foto bon penjualan hari ini sebelum pulang.",
        sound: true,
        data: { screen: "/camera" },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: CHANNELS.pengingat,
      },
    });
    setLastScheduledId(id);
    await refreshScheduled();
    showAppAlert("Pengingat Harian Aktif", `Muncul setiap hari pukul ${pad(hour)}:${pad(minute)}.`);
  };

  const cancelById = async (id: string) => {
    await Notifications.cancelScheduledNotificationAsync(id);
    if (id === lastScheduledId) setLastScheduledId(null);
    await refreshScheduled();
  };

  const describeTrigger = (trigger: Notifications.NotificationTrigger | null): string => {
    if (!trigger || !("type" in trigger)) return "-";
    if (trigger.type === "daily") return `Harian ${pad(trigger.hour)}:${pad(trigger.minute)}`;
    if (trigger.type === "timeInterval") return `Sekali, ${trigger.seconds} detik`;
    return trigger.type;
  };

  return (
    <ScreenShell>
      <ScrollView style={s.screen} contentContainerStyle={s.content}>
        <Text style={s.subtitle}>
          Notifikasi lokal dibuat oleh HP sendiri, tanpa server dan tanpa internet.
        </Text>

      <View style={s.card}>
        <Text style={s.cardTitle}>Instan & Tertunda</Text>
        <Pressable style={[s.btn, s.btnPrimary]} onPress={sendInstant}>
          <Text style={s.btnText}>Kirim Sekarang (Pesanan Dikonfirmasi)</Text>
        </Pressable>
        <Pressable style={[s.btn, s.btnSecondary]} onPress={scheduleDelayed}>
          <Text style={s.btnText}>Jadwalkan 10 Detik (Stok Menipis)</Text>
        </Pressable>
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>Pengingat Harian Setor Bon</Text>
        <View style={s.timeRow}>
          <Stepper label="Jam" value={hour} onChange={(v) => setHour((v + 24) % 24)} />
          <Text style={s.colon}>:</Text>
          <Stepper label="Menit" value={minute} step={5} onChange={(v) => setMinute((v + 60) % 60)} />
        </View>
        <Pressable style={[s.btn, s.btnPrimary]} onPress={scheduleDaily}>
          <Text style={s.btnText}>Aktifkan Pengingat {pad(hour)}:{pad(minute)}</Text>
        </Pressable>
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>Notifikasi Terjadwal ({scheduled.length})</Text>
        {lastScheduledId && <Text style={s.mono}>ID terakhir: {lastScheduledId}</Text>}
        {scheduled.length === 0 ? (
          <Text style={s.empty}>Belum ada notifikasi yang menunggu.</Text>
        ) : (
          scheduled.map((item) => (
            <View key={item.identifier} style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.rowTitle}>{item.content.title}</Text>
                <Text style={s.rowMeta}>{describeTrigger(item.trigger)}</Text>
              </View>
              <Pressable style={s.cancelBtn} onPress={() => cancelById(item.identifier)}>
                <Text style={s.cancelText}>Batalkan</Text>
              </Pressable>
            </View>
          ))
        )}
        </View>
      </ScrollView>
    </ScreenShell>
  );
}

function Stepper(props: { label: string; value: number; step?: number; onChange: (v: number) => void }) {
  const step = props.step ?? 1;
  return (
    <View style={s.stepper}>
      <Text style={s.stepLabel}>{props.label}</Text>
      <View style={s.stepRow}>
        <Pressable style={s.stepBtn} onPress={() => props.onChange(props.value - step)}>
          <Text style={s.stepBtnText}>−</Text>
        </Pressable>
        <Text style={s.stepValue}>{pad(props.value)}</Text>
        <Pressable style={s.stepBtn} onPress={() => props.onChange(props.value + step)}>
          <Text style={s.stepBtnText}>+</Text>
        </Pressable>
      </View>
    </View>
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
    gap: 10,
    borderWidth: 1,
    borderColor: "#E8E2D5",
    shadowColor: "#2A1805",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTitle: { fontSize: 15, fontWeight: "800", color: "#2E1508" },
  btn: { paddingVertical: 13, borderRadius: 14, alignItems: "center" },
  btnPrimary: { backgroundColor: "#2E1508" },
  btnSecondary: { backgroundColor: "#C2410C" },
  btnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  timeRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 10 },
  colon: { fontSize: 24, fontWeight: "900", color: "#2E1508", marginBottom: 6 },
  stepper: { alignItems: "center", gap: 4 },
  stepLabel: { fontSize: 11, color: "#6A625B", fontWeight: "700" },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#F2ECE1",
    borderWidth: 1,
    borderColor: "#E8E2D5",
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnText: { fontSize: 18, fontWeight: "800", color: "#2E1508" },
  stepValue: { fontSize: 22, fontWeight: "900", color: "#2E1508", minWidth: 34, textAlign: "center" },
  mono: { fontFamily: Platform.OS === "ios" ? "Courier" : "monospace", fontSize: 10, color: "#9E978E" },
  empty: { color: "#6A625B", fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, borderTopColor: "#F0EBE1", paddingTop: 10 },
  rowTitle: { fontWeight: "800", color: "#2E1508" },
  rowMeta: { fontSize: 12, color: "#6A625B", marginTop: 2 },
  cancelBtn: {
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#FFE4E6",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  cancelText: { color: "#E11D48", fontWeight: "800", fontSize: 12 },
});