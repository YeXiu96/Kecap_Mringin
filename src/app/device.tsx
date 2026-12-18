/*
========================================
TABLE OF CONTENTS
1.1 IMPORTS SECTION
1.2 HELPER SECTION
1.3 EXPORT DEFAULT FUNCTION (DeviceScreen)
    2.1 STATE SECTION
    2.2 FUNCTION SECTION
    2.3 MAIN RENDER SECTION
        3.1 MAIN VIEW COMPONENT
            4.1 PAGE TITLE
            4.2 EXPO-DEVICE HARDWARE INFO CARD
            4.3 EXPO-HAPTICS INTERACTIVE CONTROLLER CARD
            4.4 EXPO-SHARING STATUS CARD
1.4 STYLESHEET SECTION
========================================
*/

// 1.1 IMPORTS SECTION
import { ScreenShell } from "@/components/ScreenShell";
import {
  isGlobalHapticsEnabled,
  setGlobalHapticsEnabled,
  triggerImpact,
  triggerNotification,
  triggerSelection,
} from "@/utils/haptics";
import * as Device from "expo-device";
import * as Haptics from "expo-haptics";
import * as Sharing from "expo-sharing";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";

// 1.2 HELPER SECTION
function mapDeviceType(type: Device.DeviceType | null): string {
  switch (type) {
    case Device.DeviceType.PHONE:
      return "Ponsel (Phone)";
    case Device.DeviceType.TABLET:
      return "Tablet";
    case Device.DeviceType.DESKTOP:
      return "Desktop / Web";
    case Device.DeviceType.TV:
      return "Televisi (TV)";
    default:
      return "Tidak Diketahui";
  }
}

function formatMemory(bytes: number | null): string {
  if (!bytes) return "Tidak tersedia";
  const gb = bytes / (1024 * 1024 * 1024);
  return `${gb.toFixed(2)} GB`;
}

// 1.3 EXPORT DEFAULT FUNCTION
export default function DeviceScreen() {
  // 2.1 STATE SECTION
  const [deviceType, setDeviceType] = useState<Device.DeviceType | null>(null);
  const [sharingAvailable, setSharingAvailable] = useState<boolean | null>(null);
  const [hapticsActive, setHapticsActive] = useState<boolean>(isGlobalHapticsEnabled());
  const [lastHapticLog, setLastHapticLog] = useState<string>("Belum ada getaran yang dipicu.");

  // 2.2 FUNCTION SECTION
  useEffect(() => {
    let mounted = true;
    const loadDeviceCapabilities = async () => {
      try {
        const [detectedType, canShare] = await Promise.all([
          Device.getDeviceTypeAsync(),
          Sharing.isAvailableAsync(),
        ]);
        if (mounted) {
          setDeviceType(detectedType);
          setSharingAvailable(canShare);
        }
      } catch {
        if (mounted) {
          setDeviceType(Device.DeviceType.UNKNOWN);
          setSharingAvailable(false);
        }
      }
    };
    loadDeviceCapabilities();
    return () => {
      mounted = false;
    };
  }, []);

  const handleToggleHaptics = async (nextValue: boolean) => {
    setHapticsActive(nextValue);
    setGlobalHapticsEnabled(nextValue);
    if (nextValue) {
      await triggerSelection(true);
      setLastHapticLog("Haptic Feedback diaktifkan secara global.");
    } else {
      setLastHapticLog("Haptic Feedback dinonaktifkan.");
    }
  };

  const handleTestImpact = async (
    label: string,
    style: Haptics.ImpactFeedbackStyle,
  ) => {
    const triggered = await triggerImpact(style, hapticsActive);
    setLastHapticLog(
      triggered
        ? `Berhasil memicu Impact: ${label}`
        : `Impact (${label}) tidak dijalankan (Haptics OFF atau Web).`,
    );
  };

  const handleTestNotification = async (
    label: string,
    type: Haptics.NotificationFeedbackType,
  ) => {
    const triggered = await triggerNotification(type, hapticsActive);
    setLastHapticLog(
      triggered
        ? `Berhasil memicu Notification: ${label}`
        : `Notification (${label}) tidak dijalankan (Haptics OFF atau Web).`,
    );
  };

  const handleTestSelection = async () => {
    const triggered = await triggerSelection(hapticsActive);
    setLastHapticLog(
      triggered
        ? "Berhasil memicu Selection feedback."
        : "Selection tidak dijalankan (Haptics OFF atau Web).",
    );
  };

  // 2.3 MAIN RENDER SECTION
  return (
    <ScreenShell>
      {/* 3.1 MAIN VIEW COMPONENT */}
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.subtitle}>
        Integrasi library Expo Device Access di luar modul: expo-device, expo-haptics, dan
        expo-sharing untuk mendukung operasional sales Kecap Mringin.
      </Text>

      {/* 4.2 EXPO-DEVICE HARDWARE INFO CARD */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>📱 Identitas Perangkat (expo-device)</Text>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Merek / Manufaktur</Text>
          <Text style={styles.infoValue}>
            {Device.brand ?? "-"} ({Device.manufacturer ?? "-"})
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Model Perangkat</Text>
          <Text style={styles.infoValue}>{Device.modelName ?? "Tidak tersedia"}</Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Sistem Operasi</Text>
          <Text style={styles.infoValue}>
            {Device.osName ?? "-"} {Device.osVersion ?? ""}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Tipe Perangkat</Text>
          <Text style={styles.infoValue}>{mapDeviceType(deviceType)}</Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Perangkat Fisik</Text>
          <Text style={styles.infoValue}>
            {Device.isDevice ? "Ya (Physical Device)" : "Emulator / Simulator / Web"}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Total RAM</Text>
          <Text style={styles.infoValue}>{formatMemory(Device.totalMemory)}</Text>
        </View>
      </View>

      {/* 4.3 EXPO-HAPTICS INTERACTIVE CONTROLLER CARD */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>📳 Umpan Balik Getaran (expo-haptics)</Text>

        <View style={styles.switchRow}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <Text style={styles.switchLabel}>Aktifkan Haptic Feedback</Text>
            <Text style={styles.switchSub}>
              Berlaku pada stepper pesanan, kamera bon, check-in GPS, dan pilih berkas.
            </Text>
          </View>
          <Switch
            value={hapticsActive}
            onValueChange={handleToggleHaptics}
            trackColor={{ false: "#d1d5db", true: "#fbbf24" }}
            thumbColor={hapticsActive ? "#78350f" : "#9ca3af"}
          />
        </View>

        <View style={styles.buttonGrid}>
          <Pressable
            style={styles.hapticBtn}
            onPress={() => handleTestImpact("Light", Haptics.ImpactFeedbackStyle.Light)}
          >
            <Text style={styles.hapticBtnText}>Impact Light</Text>
          </Pressable>
          <Pressable
            style={styles.hapticBtn}
            onPress={() => handleTestImpact("Heavy", Haptics.ImpactFeedbackStyle.Heavy)}
          >
            <Text style={styles.hapticBtnText}>Impact Heavy</Text>
          </Pressable>
          <Pressable
            style={styles.hapticBtn}
            onPress={() =>
              handleTestNotification("Success", Haptics.NotificationFeedbackType.Success)
            }
          >
            <Text style={styles.hapticBtnText}>Notif Success</Text>
          </Pressable>
          <Pressable
            style={styles.hapticBtn}
            onPress={() => handleTestNotification("Error", Haptics.NotificationFeedbackType.Error)}
          >
            <Text style={styles.hapticBtnText}>Notif Error</Text>
          </Pressable>
        </View>

        <Pressable style={styles.selectionBtn} onPress={handleTestSelection}>
          <Text style={styles.selectionBtnText}>Uji Selection Feedback</Text>
        </Pressable>

        <View style={styles.logBox}>
          <Text style={styles.logText}>{lastHapticLog}</Text>
        </View>
      </View>

      {/* 4.4 EXPO-SHARING STATUS CARD */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>📤 Dukungan Share Sheet (expo-sharing)</Text>
        <Text style={styles.shareStatus}>
          Status:{" "}
          <Text style={{ fontWeight: "800", color: sharingAvailable ? "#16a34a" : "#b91c1c" }}>
            {sharingAvailable === null
              ? "Memeriksa..."
              : sharingAvailable
                ? "Tersedia pada perangkat ini"
                : "Tidak tersedia pada platform ini"}
          </Text>
        </Text>
        <Text style={styles.shareDesc}>
          Fitur expo-sharing aktif digunakan pada halaman Kamera Bon Sales dan Berkas PO Mitra
          untuk membagikan lampiran ke WhatsApp atau aplikasi admin.
        </Text>
      </View>
      </ScrollView>
    </ScreenShell>
  );
}

// 1.4 STYLESHEET SECTION
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8F6F1",
  },
  content: {
    padding: 16,
    paddingBottom: 40,
    gap: 14,
  },
  subtitle: {
    fontSize: 13,
    color: "#6A625B",
    lineHeight: 19,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E8E2D5",
    elevation: 2,
    gap: 10,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: "#2E1508",
    marginBottom: 4,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#F0EBE1",
    paddingBottom: 6,
  },
  infoLabel: {
    fontSize: 13,
    color: "#6A625B",
    fontWeight: "600",
  },
  infoValue: {
    fontSize: 13,
    color: "#1C1917",
    fontWeight: "700",
    textAlign: "right",
    flexShrink: 1,
    marginLeft: 12,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FCFAF6",
    borderWidth: 1,
    borderColor: "#E8E2D5",
    borderRadius: 12,
    padding: 12,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: "800",
    color: "#2E1508",
  },
  switchSub: {
    fontSize: 11,
    color: "#6A625B",
    marginTop: 2,
  },
  buttonGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  hapticBtn: {
    width: "48%",
    backgroundColor: "#2E1508",
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: "center",
  },
  hapticBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  selectionBtn: {
    backgroundColor: "#C2410C",
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: "center",
  },
  selectionBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  logBox: {
    backgroundColor: "#FCFAF6",
    borderWidth: 1,
    borderColor: "#E8E2D5",
    borderRadius: 10,
    padding: 10,
  },
  logText: {
    fontSize: 12,
    color: "#1C1917",
    fontWeight: "600",
  },
  shareStatus: {
    fontSize: 14,
    color: "#1C1917",
  },
  shareDesc: {
    fontSize: 12,
    color: "#6A625B",
    lineHeight: 18,
  },
});
