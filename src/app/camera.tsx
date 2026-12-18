/*
========================================
TABLE OF CONTENTS
1.1 IMPORTS SECTION
1.2 TYPE & INTERFACE SECTION
1.3 EXPORT DEFAULT FUNCTION (CameraScreen)
    2.1 STATE & REF SECTION
    2.2 FUNCTION SECTION (Permission, Flip, Capture, Save Note)
    2.3 CONDITIONAL RENDERING SECTION (Permission Loading & Denied)
    2.4 MAIN RENDERING SECTION (Camera, Preview Form, & Catatan Bon)
1.4 STYLESHEET SECTION
========================================
*/

// 1.1 IMPORTS SECTION
import { ScreenShell } from "@/components/ScreenShell";
import { showAppAlert, triggerImpact, triggerNotification, triggerSelection } from "@/utils/haptics";
import { shareLocalFile } from "@/utils/sharing";
import { CameraType, CameraView, useCameraPermissions } from "expo-camera";
import * as Device from "expo-device";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

// 1.2 TYPE & INTERFACE SECTION
export interface SalesDocNote {
  id: string;
  storeName: string;
  note: string;
  photoUri: string;
  facing: CameraType;
  deviceLabel: string;
  createdAt: string;
}

// 1.3 EXPORT DEFAULT FUNCTION
export default function CameraScreen() {
  // 2.1 STATE & REF SECTION
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [facing, setFacing] = useState<CameraType>("back");
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isTakingPhoto, setIsTakingPhoto] = useState(false);

  // Mode tampilan: 'camera' (ambil foto + form catatan) | 'list' (daftar catatan bon sementara)
  const [activeTab, setActiveTab] = useState<"camera" | "list">("camera");

  // State hasil foto & catatan bon sales (implementasi sementara di memori)
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [storeName, setStoreName] = useState("");
  const [bonNote, setBonNote] = useState("");
  const [savedDocs, setSavedDocs] = useState<SalesDocNote[]>([]);

  // 2.2 FUNCTION SECTION
  const toggleCameraFacing = async () => {
    await triggerSelection();
    setFacing((current) => (current === "back" ? "front" : "back"));
  };

  const toggleTorch = async () => {
    await triggerSelection();
    setTorchEnabled((current) => !current);
  };

  const handleTakePhoto = async () => {
    if (!cameraRef.current || !isCameraReady || isTakingPhoto) {
      return;
    }

    try {
      setIsTakingPhoto(true);
      await triggerImpact(Haptics.ImpactFeedbackStyle.Medium);
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.7,
      });

      if (photo?.uri) {
        setCapturedUri(photo.uri);
        await triggerNotification(Haptics.NotificationFeedbackType.Success);
      } else {
        await triggerNotification(Haptics.NotificationFeedbackType.Error);
        showAppAlert("Gagal", "Foto tidak berhasil diambil, silakan coba lagi.");
      }
    } catch (error: any) {
      await triggerNotification(Haptics.NotificationFeedbackType.Error);
      showAppAlert(
        "Error Kamera",
        error?.message || "Terjadi kendala saat mengambil gambar.",
      );
    } finally {
      setIsTakingPhoto(false);
    }
  };

  const handleRetake = async () => {
    await triggerSelection();
    setCapturedUri(null);
  };

  const handleSaveDocumentation = async () => {
    if (!capturedUri) return;

    const cleanStore = storeName.trim();
    const cleanNote = bonNote.trim();

    if (!cleanStore) {
      await triggerNotification(Haptics.NotificationFeedbackType.Warning);
      showAppAlert("Nama Toko Kosong", "Isi nama toko terlebih dahulu (mis. Toko A).");
      return;
    }

    const deviceLabel =
      [Device.brand, Device.modelName].filter(Boolean).join(" ") || Platform.OS;

    const newRecord: SalesDocNote = {
      id: `DOC-${Date.now().toString().slice(-5)}`,
      storeName: cleanStore,
      note: cleanNote || "Tanpa catatan tambahan",
      photoUri: capturedUri,
      facing,
      deviceLabel,
      createdAt: new Date().toLocaleString("id-ID"),
    };

    setSavedDocs((prev) => [newRecord, ...prev]);
    setCapturedUri(null);
    setStoreName("");
    setBonNote("");
    setActiveTab("list");

    await triggerNotification(Haptics.NotificationFeedbackType.Success);
    showAppAlert(
      "Dokumentasi Tersimpan",
      `Catatan bon untuk "${newRecord.storeName}" berhasil disimpan sementara.`,
    );
  };

  const handleSharePhoto = async (uri: string, label: string) => {
    await triggerImpact(Haptics.ImpactFeedbackStyle.Light);
    await shareLocalFile(uri, {
      dialogTitle: `Bagikan Foto Bon (${label})`,
      mimeType: "image/jpeg",
    });
  };

  const handleDeleteDoc = async (id: string) => {
    await triggerImpact(Haptics.ImpactFeedbackStyle.Light);
    setSavedDocs((prev) => prev.filter((item) => item.id !== id));
  };

  // 2.3 CONDITIONAL RENDERING SECTION (Sesuai pola Modul 5: Multiple Return)
  if (!permission) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#78350f" />
        <Text style={styles.infoText}>Memeriksa izin akses kamera...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.permissionTitle}>Izin Kamera Diperlukan</Text>
        <Text style={styles.permissionDesc}>
          Fitur Dokumentasi Sales membutuhkan akses kamera perangkat untuk memotret bon,
          nota pengiriman, atau kondisi stok Kecap Mringin di toko mitra.
        </Text>
        <Pressable onPress={requestPermission} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>Izinkan Akses Kamera</Text>
        </Pressable>
      </View>
    );
  }

  // 2.4 MAIN RENDERING SECTION
  return (
    <ScreenShell>
      <View style={styles.container}>
      {/* Header Tab Switcher: Kamera vs Daftar Catatan Sementara */}
      <View style={styles.tabBar}>
        <Pressable
          onPress={() => {
            triggerSelection();
            setActiveTab("camera");
          }}
          style={[styles.tabItem, activeTab === "camera" && styles.tabItemActive]}
        >
          <Text style={[styles.tabText, activeTab === "camera" && styles.tabTextActive]}>
            📷 Ambil Foto Bon
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            triggerSelection();
            setActiveTab("list");
          }}
          style={[styles.tabItem, activeTab === "list" && styles.tabItemActive]}
        >
          <Text style={[styles.tabText, activeTab === "list" && styles.tabTextActive]}>
            📋 Catatan ({savedDocs.length})
          </Text>
        </Pressable>
      </View>

      {activeTab === "list" ? (
        /* TAMPILAN DAFTAR DOKUMENTASI BON SEMENTARA */
        <FlatList
          data={savedDocs}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>Belum ada dokumentasi bon</Text>
              <Text style={styles.emptyDesc}>
                Ambil foto nota atau bon toko di tab &quot;Ambil Foto Bon&quot; untuk mencatat kunjungan sales.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.docCard}>
              <Image source={{ uri: item.photoUri }} style={styles.docThumbnail} contentFit="cover" />
              <View style={styles.docInfo}>
                <View style={styles.docHeaderRow}>
                  <Text style={styles.docStore}>{item.storeName}</Text>
                  <Text style={styles.docIdBadge}>{item.id}</Text>
                </View>
                <Text style={styles.docNote}>{item.note}</Text>
                <Text style={styles.docMeta}>
                  🕒 {item.createdAt} • Kamera: {item.facing === "back" ? "Belakang" : "Depan"}
                </Text>
                <Text style={styles.docDeviceMeta}>📱 Perangkat: {item.deviceLabel}</Text>
                <View style={styles.docActionRow}>
                  <Pressable
                    onPress={() => handleSharePhoto(item.photoUri, item.storeName)}
                    style={styles.shareLink}
                  >
                    <Text style={styles.shareLinkText}>📤 Bagikan Foto</Text>
                  </Pressable>
                  <Pressable onPress={() => handleDeleteDoc(item.id)} style={styles.deleteLink}>
                    <Text style={styles.deleteLinkText}>Hapus Catatan</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          )}
        />
      ) : capturedUri ? (
        /* TAMPILAN PREVIEW FOTO + FORM CATATAN BON KASAR */
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView contentContainerStyle={styles.previewScroll} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionHeading}>Preview Foto Dokumentasi</Text>
            <Image source={{ uri: capturedUri }} style={styles.previewImage} contentFit="cover" />

            <View style={styles.formCard}>
              <Text style={styles.inputLabel}>NAMA TOKO / MITRA *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Contoh: Toko A / Warung Bu Sari"
                placeholderTextColor="#9ca3af"
                value={storeName}
                onChangeText={setStoreName}
              />

              <Text style={styles.inputLabel}>CATATAN BON / KETERANGAN SALES</Text>
              <TextInput
                style={[styles.textInput, styles.textArea]}
                placeholder="Contoh: Bon 5 dus Kecap Manis 250ml, jatuh tempo 14 hari"
                placeholderTextColor="#9ca3af"
                value={bonNote}
                onChangeText={setBonNote}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />

              <View style={styles.formActionRow}>
                <Pressable onPress={handleRetake} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Foto Ulang</Text>
                </Pressable>
                <Pressable onPress={handleSaveDocumentation} style={styles.saveButton}>
                  <Text style={styles.primaryButtonText}>Simpan Catatan</Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => handleSharePhoto(capturedUri, storeName.trim() || "Preview Bon")}
                style={styles.sharePreviewBtn}
              >
                <Text style={styles.sharePreviewBtnText}>📤 Bagikan Langsung (expo-sharing)</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        /* TAMPILAN LIVE CAMERA VIEW (CameraView self-closing + overlay sibling agar tombol tampil) */
        <View style={styles.cameraWrapper}>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing={facing}
            enableTorch={torchEnabled}
            onCameraReady={() => setIsCameraReady(true)}
          />

          <View style={styles.cameraOverlay} pointerEvents="box-none">
            {/* Top Bar Overlay */}
            <View style={styles.cameraTopOverlay}>
              <View style={styles.badgeOverlay}>
                <Text style={styles.badgeOverlayText}>
                  📸 Dokumentasi Sales • {facing === "back" ? "Belakang" : "Depan"}
                </Text>
              </View>
              {facing === "back" && (
                <Pressable onPress={toggleTorch} style={styles.overlayIconBtn}>
                  <Text style={styles.overlayIconText}>
                    {torchEnabled ? "🔦 Flash ON" : "⚡ Flash OFF"}
                  </Text>
                </Pressable>
              )}
            </View>

            {/* Bottom Controls Overlay */}
            <View style={styles.cameraBottomOverlay}>
              <Pressable onPress={toggleCameraFacing} style={styles.controlBtn}>
                <Text style={styles.controlBtnText}>🔄 Ganti Kamera</Text>
              </Pressable>

              <Pressable
                onPress={handleTakePhoto}
                disabled={!isCameraReady || isTakingPhoto}
                style={[
                  styles.shutterBtn,
                  (!isCameraReady || isTakingPhoto) && { opacity: 0.5 },
                ]}
              >
                {isTakingPhoto ? (
                  <ActivityIndicator color="#78350f" />
                ) : (
                  <View style={styles.shutterInner} />
                )}
              </Pressable>

              <View style={styles.hintBox}>
                <Text style={styles.hintText}>Arahkan ke nota / bon toko</Text>
              </View>
            </View>
          </View>
        </View>
      )}
      </View>
    </ScreenShell>
  );
}

// 1.4 STYLESHEET SECTION
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8F6F1",
  },
  centerContainer: {
    flex: 1,
    backgroundColor: "#F8F6F1",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  infoText: {
    marginTop: 12,
    fontSize: 14,
    color: "#2E1508",
    fontWeight: "700",
  },
  permissionTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: "#2E1508",
    marginBottom: 8,
    textAlign: "center",
  },
  permissionDesc: {
    fontSize: 14,
    color: "#6A625B",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  primaryButton: {
    backgroundColor: "#2E1508",
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#ffffff",
    fontWeight: "800",
    fontSize: 14,
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#F2ECE1",
    borderBottomWidth: 1,
    borderBottomColor: "#E8E2D5",
    padding: 6,
    gap: 6,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  tabItemActive: {
    backgroundColor: "#2E1508",
  },
  tabText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#6A625B",
  },
  tabTextActive: {
    color: "#ffffff",
    fontWeight: "800",
  },
  cameraWrapper: {
    flex: 1,
    position: "relative",
    backgroundColor: "#000000",
  },
  cameraOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: "space-between",
  },
  cameraTopOverlay: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
  },
  badgeOverlay: {
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  badgeOverlayText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "600",
  },
  overlayIconBtn: {
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  overlayIconText: {
    color: "#fde68a",
    fontSize: 12,
    fontWeight: "700",
  },
  cameraBottomOverlay: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    paddingTop: 18,
    paddingBottom: Platform.OS === "ios" ? 34 : 20,
    paddingHorizontal: 16,
  },
  controlBtn: {
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    width: 112,
    alignItems: "center",
  },
  controlBtnText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
  },
  shutterBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 4,
    borderColor: "#fde68a",
  },
  shutterInner: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#78350f",
  },
  hintBox: {
    width: 112,
    alignItems: "center",
  },
  hintText: {
    color: "#e5e7eb",
    fontSize: 11,
    textAlign: "center",
  },
  previewScroll: {
    padding: 16,
    paddingBottom: 40,
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: "700",
    color: "#451a03",
    marginBottom: 10,
  },
  previewImage: {
    width: "100%",
    height: 260,
    borderRadius: 14,
    backgroundColor: "#e5e7eb",
    marginBottom: 16,
  },
  formCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 16,
    gap: 10,
    elevation: 2,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#78350f",
    letterSpacing: 0.5,
  },
  textInput: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#1f2937",
    backgroundColor: "#f9fafb",
  },
  textArea: {
    minHeight: 80,
  },
  formActionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: "#e5e7eb",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  secondaryButtonText: {
    color: "#374151",
    fontWeight: "700",
    fontSize: 14,
  },
  saveButton: {
    flex: 2,
    backgroundColor: "#2E1508",
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 12,
  },
  emptyBox: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 24,
    alignItems: "center",
    marginTop: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#451a03",
    marginBottom: 6,
  },
  emptyDesc: {
    fontSize: 13,
    color: "#6b7280",
    textAlign: "center",
    lineHeight: 19,
  },
  docCard: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 12,
    gap: 12,
    elevation: 2,
  },
  docThumbnail: {
    width: 84,
    height: 84,
    borderRadius: 10,
    backgroundColor: "#f3f4f6",
  },
  docInfo: {
    flex: 1,
    justifyContent: "space-between",
  },
  docHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  docStore: {
    fontSize: 15,
    fontWeight: "700",
    color: "#451a03",
    flex: 1,
  },
  docIdBadge: {
    fontSize: 10,
    fontWeight: "700",
    color: "#78350f",
    backgroundColor: "#fef3c7",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  docNote: {
    fontSize: 13,
    color: "#374151",
    marginTop: 4,
  },
  docMeta: {
    fontSize: 11,
    color: "#6b7280",
    marginTop: 6,
  },
  docDeviceMeta: {
    fontSize: 11,
    color: "#92400e",
    fontWeight: "600",
    marginTop: 2,
  },
  docActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginTop: 8,
  },
  shareLink: {
    backgroundColor: "#fef3c7",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  shareLinkText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#78350f",
  },
  sharePreviewBtn: {
    backgroundColor: "#C2410C",
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 4,
  },
  sharePreviewBtnText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 13,
  },
  deleteLink: {
    alignSelf: "flex-start",
  },
  deleteLinkText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#b91c1c",
  },
});
