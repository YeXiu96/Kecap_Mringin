/*
===========================================
TABLE OF CONTENTS
1.1 IMPORTS SECTION
1.2 EXPORT DEFAULT FUNCTION
    2.1 STATE SECTION
    2.2 FUNCTION SECTION
    2.3 CONDITIONAL RENDERING
    2.4 MAIN RENDERING
1.3 STYLESHEET SECTION
===========================================
*/

// 1.1 IMPORTS SECTION
import { useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from "react-native";
import { CameraView, CameraType, useCameraPermissions } from "expo-camera";

// 1.2 EXPORT DEFAULT FUNCTION
export default function CameraScreen() {
  // 2.1 STATE SECTION
  const [facing, setFacing] = useState<CameraType>("back");
  const [permission, requestPermission] = useCameraPermissions();

  // 2.2 FUNCTION SECTION
  function toggleCameraFacing() {
    setFacing((current) => {
      const next = current === "back" ? "front" : "back";
      console.log(`[Camera] Switch facing: ${current} -> ${next}`);
      return next;
    });
  }

  // 2.3 CONDITIONAL RENDERING
  if (!permission) {
    return (
      <View style={styles.container}>
        <Text style={styles.message}>Memeriksa permission kamera...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.container}>
        <Text style={styles.message}>Aplikasi membutuhkan akses kamera</Text>
        <Pressable style={styles.button} onPress={requestPermission}>
          <Text style={styles.buttonText}>Izinkan Kamera</Text>
        </Pressable>
      </View>
    );
  }

  // 2.4 MAIN RENDERING
  return (
    <View style={styles.cameraContainer}>
      {/* Komponen CameraView dengan key={facing} agar native preview me-refresh ke kamera depan/belakang */}
      <CameraView
        key={facing}
        style={StyleSheet.absoluteFill}
        facing={facing}
      />

      {/* Button diletakkan di luar/di atas CameraView dengan zIndex agar touch event tidak tertelan oleh native camera preview di iOS */}
      <View style={styles.buttonOverlay} pointerEvents="box-none">
        <TouchableOpacity
          style={styles.flipButton}
          onPress={toggleCameraFacing}
          activeOpacity={0.7}
        >
          <Text style={styles.flipButtonText}>
            {facing === "back" ? "Ganti Kamera Depan" : "Ganti Kamera Belakang"}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// 1.3 STYLESHEET SECTION
const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    paddingTop: Platform.OS === "ios" ? 48 : 24,
    backgroundColor: "#ffffff",
  },
  message: {
    textAlign: "center",
    fontSize: 16,
    color: "#111827",
    marginBottom: 16,
  },
  button: {
    backgroundColor: "#1f2937",
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: "center",
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 14,
  },
  cameraContainer: {
    flex: 1,
    backgroundColor: "#000000",
  },
  buttonOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: Platform.OS === "ios" ? 48 : 32,
    zIndex: 999,
  },
  flipButton: {
    backgroundColor: "rgba(0, 0, 0, 0.7)",
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.6)",
    alignItems: "center",
    elevation: 8,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
  },
  flipButtonText: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#ffffff",
  },
});
