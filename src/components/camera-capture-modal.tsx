import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CameraType, CameraView, useCameraPermissions } from "expo-camera";
import { AppIcon } from "@/components/app-icon";
import { FontFamily, WireframeTheme } from "@/constants/theme";
import { type CompressedPhoto, compressPhotoFromUri } from "@/services/mediaService";

const C = WireframeTheme.colors;

interface CameraCaptureModalProps {
  visible: boolean;
  title?: string;
  onClose: () => void;
  onCaptured: (photo: CompressedPhoto) => void;
}

/**
 * Komponen kamera native berbasis expo-camera (Modul 5 - Device Access).
 * Mendukung pemeriksaan izin (useCameraPermissions), live preview (<CameraView />),
 * pergantian kamera depan/belakang, dan kompresi foto otomatis.
 */
export function CameraCaptureModal({
  visible,
  title = "Ambil Foto Nota",
  onClose,
  onCaptured,
}: CameraCaptureModalProps) {
  const [facing, setFacing] = useState<CameraType>("back");
  const [capturing, setCapturing] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const toggleFacing = () => {
    setFacing((prev) => (prev === "back" ? "front" : "back"));
  };

  const handleCapture = async () => {
    if (!cameraRef.current || capturing || !cameraReady) return;
    setCapturing(true);
    setErrorMsg(null);
    try {
      const captured = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        skipProcessing: false,
      });
      if (!captured?.uri) {
        setErrorMsg("Gagal mengambil gambar dari kamera.");
        return;
      }
      const compressed = await compressPhotoFromUri(captured.uri);
      if (!compressed) {
        setErrorMsg("Gagal memproses hasil foto.");
        return;
      }
      onCaptured(compressed);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || "Kamera gagal memotret.");
    } finally {
      setCapturing(false);
    }
  };

  const renderBody = () => {
    if (!permission) {
      return (
        <View style={s.centerBox}>
          <ActivityIndicator size="large" color={C.primary} />
          <Text style={s.infoText}>Memeriksa izin kamera...</Text>
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={s.centerBox}>
          <View style={s.iconBadge}>
            <AppIcon name="camera" size={28} color={C.primary} />
          </View>
          <Text style={s.permTitle}>Izin Kamera Diperlukan</Text>
          <Text style={s.infoText}>
            Aplikasi membutuhkan akses kamera untuk memotret bukti nota secara langsung.
          </Text>
          <Pressable onPress={() => void requestPermission()} style={s.primaryBtn}>
            <Text style={s.primaryBtnText}>Izinkan Kamera</Text>
          </Pressable>
          <Pressable onPress={onClose} style={s.cancelBtn}>
            <Text style={s.cancelBtnText}>Batal</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <View style={s.cameraRoot}>
        <CameraView
          ref={cameraRef}
          style={{ flex: 1 }}
          facing={facing}
          onCameraReady={() => setCameraReady(true)}
        />

        <View style={s.topBar}>
          <Pressable onPress={onClose} style={s.circleBtn}>
            <AppIcon name="close" size={22} color="#FFFFFF" />
          </Pressable>
          <Text style={s.topTitle}>{title}</Text>
          <Pressable onPress={toggleFacing} style={s.circleBtn}>
            <AppIcon name="flip-camera" size={22} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={s.bottomBar}>
          {errorMsg ? <Text style={s.errorBanner}>{errorMsg}</Text> : null}
          <Text style={s.hintText}>
            Arahkan kamera ke nota ({facing === "back" ? "Kamera Belakang" : "Kamera Depan"})
          </Text>
          <Pressable
            onPress={() => void handleCapture()}
            disabled={capturing || !cameraReady}
            style={[s.shutterOuter, (capturing || !cameraReady) && { opacity: 0.6 }]}
          >
            {capturing ? (
              <ActivityIndicator color={C.primary} />
            ) : (
              <View style={s.shutterInner} />
            )}
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.modalRoot}>{renderBody()}</View>
    </Modal>
  );
}

const s = StyleSheet.create({
  modalRoot: {
    flex: 1,
    backgroundColor: "#000000",
  },
  cameraRoot: {
    flex: 1,
    position: "relative",
  },
  centerBox: {
    flex: 1,
    backgroundColor: C.surface,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 28,
    gap: 12,
  },
  iconBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: C.primaryContainer,
    justifyContent: "center",
    alignItems: "center",
  },
  permTitle: {
    fontSize: 18,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    textAlign: "center",
  },
  infoText: {
    fontSize: 13,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    textAlign: "center",
    lineHeight: 20,
  },
  primaryBtn: {
    marginTop: 6,
    backgroundColor: C.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 9999,
  },
  primaryBtnText: {
    color: C.onPrimary,
    fontSize: 14,
    fontFamily: FontFamily.headingBold,
  },
  cancelBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  cancelBtnText: {
    color: C.muted,
    fontSize: 13,
    fontFamily: FontFamily.bodySemiBold,
  },
  topBar: {
    position: "absolute",
    top: 48,
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  topTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontFamily: FontFamily.headingBold,
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowRadius: 4,
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  bottomBar: {
    position: "absolute",
    bottom: 36,
    left: 20,
    right: 20,
    alignItems: "center",
    gap: 12,
  },
  hintText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontFamily: FontFamily.bodyMedium,
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
  },
  errorBanner: {
    color: "#FFFFFF",
    fontSize: 12,
    fontFamily: FontFamily.bodySemiBold,
    backgroundColor: C.error,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#FFFFFF",
  },
});
