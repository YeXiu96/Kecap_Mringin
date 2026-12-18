/*
========================================
TABLE OF CONTENTS
1.1 IMPORTS SECTION
1.2 CONSTANTS & HELPER SECTION
1.3 EXPORT DEFAULT FUNCTION (LocationScreen)
    2.1 STATE SECTION
    2.2 FUNCTION SECTION
    2.3 MAIN RENDER SECTION
        3.1 MAIN VIEW COMPONENT
            4.1 PAGE TITLE
            4.2 OUTLET NAME INPUT & GET LOCATION BUTTON
            4.3 LOCATION RESULTS (IF ANY)
                5.1 LOCATION RESULTS MAIN VIEW COMPONENT
                    6.1 LATITUDE
                    6.2 LONGITUDE
                    6.3 ACCURACY
                    6.4 ESTIMATED DISTANCE TO FACTORY
            4.4 CHECK-IN HISTORY LIST
1.4 STYLESHEET SECTION
========================================
*/

// 1.1 IMPORTS SECTION
import { ScreenShell } from "@/components/ScreenShell";
import { showAppAlert, triggerImpact, triggerNotification } from "@/utils/haptics";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

// 1.2 CONSTANTS & HELPER SECTION
const FACTORY_COORDS = {
  name: "Pabrik Kecap Mringin (Blitar)",
  latitude: -8.0955,
  longitude: 112.1609,
};

interface CheckInRecord {
  id: string;
  outletName: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  distanceKm: number;
  recordedAt: string;
}

/**
 * Menghitung jarak Haversine (km) antara titik sales dan pabrik Kecap Mringin.
 */
function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
}

// 1.3 EXPORT DEFAULT FUNCTION
export default function LocationScreen() {
  // 2.1 STATE SECTION
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<Location.PermissionStatus | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [outletName, setOutletName] = useState("");
  const [checkIns, setCheckIns] = useState<CheckInRecord[]>([]);

  // 2.2 FUNCTION SECTION
  async function getLocation() {
    setIsLoading(true);
    await triggerImpact(Haptics.ImpactFeedbackStyle.Light);

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      setPermissionStatus(status);

      if (status !== Location.PermissionStatus.GRANTED) {
        await triggerNotification(Haptics.NotificationFeedbackType.Error);
        showAppAlert(
          "Izin Lokasi Ditolak",
          "Aplikasi membutuhkan izin lokasi foreground untuk mencatat koordinat kunjungan toko mitra.",
        );
        return;
      }

      const currentLocation = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      setLocation(currentLocation);
      await triggerNotification(Haptics.NotificationFeedbackType.Success);
    } catch (error: unknown) {
      await triggerNotification(Haptics.NotificationFeedbackType.Error);
      const message =
        error instanceof Error
          ? error.message
          : "Gagal mengambil koordinat GPS. Pastikan GPS perangkat aktif.";
      showAppAlert("Error Lokasi", message);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSaveCheckIn() {
    if (!location) return;
    const cleanOutlet = outletName.trim();
    if (!cleanOutlet) {
      await triggerNotification(Haptics.NotificationFeedbackType.Warning);
      showAppAlert("Nama Toko Kosong", "Masukkan nama toko mitra sebelum menyimpan check-in.");
      return;
    }

    const distanceKm = calculateDistanceKm(
      location.coords.latitude,
      location.coords.longitude,
      FACTORY_COORDS.latitude,
      FACTORY_COORDS.longitude,
    );

    const record: CheckInRecord = {
      id: `LOC-${Date.now().toString().slice(-5)}`,
      outletName: cleanOutlet,
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy,
      distanceKm,
      recordedAt: new Date().toLocaleTimeString("id-ID"),
    };

    setCheckIns((prev) => [record, ...prev]);
    setOutletName("");
    await triggerNotification(Haptics.NotificationFeedbackType.Success);
    showAppAlert("Check-In Tersimpan", `Koordinat ${cleanOutlet} berhasil dicatat.`);
  }

  const distanceToFactory = location
    ? calculateDistanceKm(
        location.coords.latitude,
        location.coords.longitude,
        FACTORY_COORDS.latitude,
        FACTORY_COORDS.longitude,
      )
    : null;

  // 2.3 MAIN RENDER SECTION
  return (
    <ScreenShell>
      {/* 3.1 MAIN VIEW COMPONENT */}
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.subtitle}>
          Catat titik koordinat GPS kunjungan sales dan estimasi jarak pengiriman dari{" "}
          {FACTORY_COORDS.name}.
        </Text>

      {/* 4.2 OUTLET NAME INPUT & GET LOCATION BUTTON */}
      <View style={styles.actionCard}>
        <Text style={styles.inputLabel}>NAMA TOKO / MITRA (OPSIONAL CHECK-IN)</Text>
        <TextInput
          style={styles.textInput}
          placeholder="Contoh: Warung Mbak Tin Blitar"
          placeholderTextColor="#9ca3af"
          value={outletName}
          onChangeText={setOutletName}
        />

        <Pressable
          style={[styles.button, isLoading && styles.buttonDisabled]}
          onPress={getLocation}
          disabled={isLoading}
        >
          {isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color="#ffffff" />
              <Text style={styles.buttonText}>Mengambil Koordinat GPS...</Text>
            </View>
          ) : (
            <Text style={styles.buttonText}>📍 Ambil Lokasi Saat Ini</Text>
          )}
        </Pressable>

        {permissionStatus && (
          <View style={styles.statusPill}>
            <Text style={styles.statusPillText}>
              Status Izin: {permissionStatus.toUpperCase()}
            </Text>
          </View>
        )}
      </View>

      {/* 4.3 LOCATION RESULTS (IF ANY) */}
      {location && (
        // 5.1 LOCATION RESULTS MAIN VIEW COMPONENT
        <View style={styles.result}>
          <Text style={styles.resultHeader}>Hasil Pembacaan GPS Perangkat</Text>

          {/* 6.1 LATITUDE */}
          <Text style={styles.label}>Latitude</Text>
          <Text style={styles.value}>{location.coords.latitude.toFixed(6)}</Text>

          {/* 6.2 LONGITUDE */}
          <Text style={styles.label}>Longitude</Text>
          <Text style={styles.value}>{location.coords.longitude.toFixed(6)}</Text>

          {/* 6.3 ACCURACY */}
          <Text style={styles.label}>Accuracy</Text>
          <Text style={styles.value}>
            {location.coords.accuracy !== null
              ? `${location.coords.accuracy.toFixed(2)} meter`
              : "Tidak tersedia"}
          </Text>

          {/* 6.4 ESTIMATED DISTANCE TO FACTORY */}
          {distanceToFactory !== null && (
            <>
              <Text style={styles.label}>Estimasi Jarak ke Pabrik Blitar</Text>
              <Text style={styles.distanceValue}>{distanceToFactory.toFixed(2)} km</Text>
            </>
          )}

          <Pressable style={styles.secondaryButton} onPress={handleSaveCheckIn}>
            <Text style={styles.secondaryButtonText}>Simpan Check-In Kunjungan</Text>
          </Pressable>
        </View>
      )}

      {/* 4.4 CHECK-IN HISTORY LIST */}
      {checkIns.length > 0 && (
        <View style={styles.historySection}>
          <Text style={styles.historyTitle}>Riwayat Check-In Sesi Ini ({checkIns.length})</Text>
          {checkIns.map((item) => (
            <View key={item.id} style={styles.historyCard}>
              <View style={styles.historyHeader}>
                <Text style={styles.historyOutlet}>{item.outletName}</Text>
                <Text style={styles.historyBadge}>{item.id}</Text>
              </View>
              <Text style={styles.historyCoord}>
                Koordinat: {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}
              </Text>
              <Text style={styles.historyMeta}>
                Akurasi: {item.accuracy !== null ? `${item.accuracy.toFixed(1)} m` : "-"} • Jarak:{" "}
                {item.distanceKm.toFixed(2)} km • {item.recordedAt}
              </Text>
            </View>
          ))}
        </View>
      )}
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
  },
  subtitle: {
    fontSize: 13,
    color: "#6A625B",
    lineHeight: 19,
    marginBottom: 14,
  },
  actionCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#E8E2D5",
    elevation: 2,
    gap: 10,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#6A625B",
    letterSpacing: 0.6,
  },
  textInput: {
    borderWidth: 1.5,
    borderColor: "#E8E2D5",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#1C1917",
    backgroundColor: "#FCFAF6",
  },
  button: {
    backgroundColor: "#2E1508",
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 4,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
  statusPill: {
    alignSelf: "flex-start",
    backgroundColor: "#F2ECE1",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#2E1508",
  },
  result: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    elevation: 2,
    borderWidth: 1,
    borderColor: "#E8E2D5",
    marginBottom: 16,
  },
  resultHeader: {
    fontSize: 16,
    fontWeight: "900",
    color: "#2E1508",
    marginBottom: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    color: "#6A625B",
    marginTop: 8,
  },
  value: {
    fontSize: 16,
    fontWeight: "800",
    color: "#1C1917",
    marginTop: 2,
  },
  distanceValue: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0D9488",
    marginTop: 2,
  },
  secondaryButton: {
    backgroundColor: "#C2410C",
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 16,
  },
  secondaryButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
  historySection: {
    gap: 10,
  },
  historyTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: "#2E1508",
  },
  historyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E8E2D5",
    elevation: 1,
  },
  historyHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  historyOutlet: {
    fontSize: 15,
    fontWeight: "800",
    color: "#2E1508",
    flex: 1,
  },
  historyBadge: {
    fontSize: 10,
    fontWeight: "800",
    color: "#C2410C",
    backgroundColor: "#FFEDD5",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  historyCoord: {
    fontSize: 13,
    color: "#1C1917",
    fontWeight: "600",
  },
  historyMeta: {
    fontSize: 11,
    color: "#6A625B",
    marginTop: 4,
  },
});
