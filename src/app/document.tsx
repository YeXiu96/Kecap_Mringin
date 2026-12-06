/*
========================================
TABLE OF CONTENTS
1.1 IMPORTS SECTION
1.2 HELPER SECTION
1.3 EXPORT DEFAULT FUNCTION (DocumentScreen)
    2.1 STATE SECTION
    2.2 FUNCTION SECTION
    2.3 MAIN RENDER SECTION
        3.1 MAIN VIEW COMPONENT
            4.1 PAGE TITLE
            4.2 PICK DOCUMENT BUTTON & STATUS BANNER
            4.3 DOCUMENT INFORMATION (IF ANY)
                5.1 DOCUMENT INFORMATION MAIN VIEW COMPONENT
                    6.1 FILE NAME
                    6.2 FILE SIZE
                    6.3 FILE MIME TYPE
                    6.4 FILE URI
                    6.5 SHARE ACTION (EXPO-SHARING)
            4.4 RECENT PICKED DOCUMENTS LIST
1.4 STYLESHEET SECTION
========================================
*/

// 1.1 IMPORTS SECTION
import { showAppAlert, triggerImpact, triggerNotification } from "@/utils/haptics";
import { shareLocalFile } from "@/utils/sharing";
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

// 1.2 HELPER SECTION
function formatFileSize(bytes?: number): string {
  if (bytes === undefined || bytes === null) {
    return "Tidak diketahui";
  }
  if (bytes < 1024) {
    return `${bytes} bytes`;
  }
  if (bytes < 1024 * 1024) {
    return `${bytes} bytes (${(bytes / 1024).toFixed(1)} KB)`;
  }
  return `${bytes} bytes (${(bytes / (1024 * 1024)).toFixed(2)} MB)`;
}

async function copyIntoAppCache(asset: DocumentPicker.DocumentPickerAsset): Promise<DocumentPicker.DocumentPickerAsset> {
  const folder = new Directory(Paths.cache, "documents");
  folder.create({ intermediates: true, idempotent: true });

  const target = new File(folder, asset.name);
  await new File(asset.uri).copy(target, { overwrite: true });

  return { ...asset, uri: target.uri };
}

// 1.3 EXPORT DEFAULT FUNCTION
export default function DocumentScreen() {
  // 2.1 STATE SECTION
  const [document, setDocument] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [pickerStatus, setPickerStatus] = useState<string>(
    "Belum ada berkas PO atau faktur mitra yang dipilih.",
  );
  const [recentDocs, setRecentDocs] = useState<DocumentPicker.DocumentPickerAsset[]>([]);

  // 2.2 FUNCTION SECTION
  async function pickDocument() {
    await triggerImpact(Haptics.ImpactFeedbackStyle.Light);

    try {
      const result: DocumentPicker.DocumentPickerResult = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: Platform.OS !== "android",
        multiple: false,
      });

      if (result.canceled) {
        setPickerStatus("Pemilihan dokumen dibatalkan oleh pengguna.");
        await triggerNotification(Haptics.NotificationFeedbackType.Warning);
        return;
      }

      if (result.assets && result.assets.length > 0) {
        const pickedAsset = Platform.OS === "android" ? await copyIntoAppCache(result.assets[0]) : result.assets[0];
        setDocument(pickedAsset);
        setPickerStatus(`Berkas "${pickedAsset.name}" berhasil dimuat.`);
        setRecentDocs((prev) => [
          pickedAsset,
          ...prev.filter((item) => item.uri !== pickedAsset.uri),
        ]);
        await triggerNotification(Haptics.NotificationFeedbackType.Success);
      }
    } catch (error: unknown) {
      await triggerNotification(Haptics.NotificationFeedbackType.Error);
      const message = error instanceof Error ? error.message : "Gagal membuka pemilih dokumen.";
      showAppAlert("Error Dokumen", message);
    }
  }

  async function handleShareDocument(asset: DocumentPicker.DocumentPickerAsset) {
    await triggerImpact(Haptics.ImpactFeedbackStyle.Medium);
    await shareLocalFile(asset.uri, {
      dialogTitle: `Bagikan Berkas: ${asset.name}`,
      mimeType: asset.mimeType,
    });
  }

  // 2.3 MAIN RENDER SECTION
  return (
    // 3.1 MAIN VIEW COMPONENT
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* 4.1 PAGE TITLE */}
      <Text style={styles.title}>Berkas PO & Dokumen Mitra</Text>
      <Text style={styles.subtitle}>
        Pilih dokumen Purchase Order (PO), surat jalan, atau lampiran PDF/gambar toko mitra Kecap
        Mringin langsung dari penyimpanan perangkat.
      </Text>

      {/* 4.2 PICK DOCUMENT BUTTON & STATUS BANNER */}
      <View style={styles.actionCard}>
        <Pressable style={styles.button} onPress={pickDocument}>
          <Text style={styles.buttonText}>📄 Pilih Dokumen Mitra</Text>
        </Pressable>

        <View style={styles.statusBanner}>
          <Text style={styles.statusBannerText}>{pickerStatus}</Text>
        </View>
      </View>

      {/* 4.3 DOCUMENT INFORMATION (IF ANY) */}
      {document && (
        // 5.1 DOCUMENT INFORMATION MAIN VIEW COMPONENT
        <View style={styles.result}>
          <Text style={styles.resultHeader}>Detail Berkas Terpilih</Text>

          {/* 6.1 FILE NAME */}
          <Text style={styles.label}>Nama File</Text>
          <Text style={styles.value}>{document.name}</Text>

          {/* 6.2 FILE SIZE */}
          <Text style={styles.label}>Ukuran</Text>
          <Text style={styles.value}>{formatFileSize(document.size)}</Text>

          {/* 6.3 FILE MIME TYPE */}
          <Text style={styles.label}>MIME Type</Text>
          <Text style={styles.value}>{document.mimeType ?? "Tidak diketahui"}</Text>

          {/* 6.4 FILE URI */}
          <Text style={styles.label}>URI Lokal</Text>
          <Text style={styles.uri}>{document.uri}</Text>

          {/* 6.5 SHARE ACTION (EXPO-SHARING) */}
          <Pressable
            style={styles.shareButton}
            onPress={() => handleShareDocument(document)}
          >
            <Text style={styles.shareButtonText}>📤 Bagikan Berkas ke Admin</Text>
          </Pressable>
        </View>
      )}

      {/* 4.4 RECENT PICKED DOCUMENTS LIST */}
      {recentDocs.length > 0 && (
        <View style={styles.historySection}>
          <Text style={styles.historyTitle}>Riwayat Berkas Sesi Ini ({recentDocs.length})</Text>
          {recentDocs.map((item) => (
            <Pressable
              key={item.uri}
              style={styles.historyCard}
              onPress={() => {
                setDocument(item);
                setPickerStatus(`Menampilkan berkas "${item.name}".`);
              }}
            >
              <Text style={styles.historyName}>{item.name}</Text>
              <Text style={styles.historyMeta}>
                {item.mimeType ?? "unknown"} • {formatFileSize(item.size)}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

// 1.4 STYLESHEET SECTION
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fef3c7",
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: "#78350f",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    color: "#78350f",
    lineHeight: 19,
    marginBottom: 16,
  },
  actionCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    elevation: 2,
    gap: 10,
  },
  button: {
    backgroundColor: "#78350f",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 14,
  },
  statusBanner: {
    backgroundColor: "#fef3c7",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statusBannerText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#92400e",
  },
  result: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 16,
    elevation: 2,
    borderWidth: 1,
    borderColor: "#fde68a",
    marginBottom: 16,
  },
  resultHeader: {
    fontSize: 16,
    fontWeight: "800",
    color: "#451a03",
    marginBottom: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: "600",
    color: "#6b7280",
    marginTop: 10,
  },
  value: {
    fontSize: 15,
    fontWeight: "700",
    color: "#111827",
    marginTop: 2,
  },
  uri: {
    fontSize: 12,
    color: "#4b5563",
    marginTop: 2,
    backgroundColor: "#f3f4f6",
    padding: 8,
    borderRadius: 8,
  },
  shareButton: {
    backgroundColor: "#b45309",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 16,
  },
  shareButtonText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 14,
  },
  historySection: {
    gap: 8,
  },
  historyTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#78350f",
  },
  historyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 12,
    elevation: 1,
  },
  historyName: {
    fontSize: 14,
    fontWeight: "700",
    color: "#451a03",
  },
  historyMeta: {
    fontSize: 11,
    color: "#6b7280",
    marginTop: 2,
  },
});
