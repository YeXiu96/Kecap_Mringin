import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";

function showAuthAlert(title: string, message: string, onOk?: () => void) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
    }
    if (onOk) onOk();
  } else {
    Alert.alert(title, message, [{ text: "OK", onPress: onOk }]);
  }
}

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const [loading, setLoading] = useState(false);

  // TUGAS 2: Supabase Auth Flow (Sign In & Sign Up dengan Loading States dan Validasi)
  const handleAuth = async () => {
    const cleanEmail = email.trim();
    const cleanPassword = password.trim();
    const cleanFullName = fullName.trim();

    if (!cleanEmail || !cleanPassword) {
      showAuthAlert("Validasi Gagal", "Harap masukkan email dan kata sandi.");
      return;
    }

    if (cleanPassword.length < 6) {
      showAuthAlert("Kata Sandi Lemah", "Kata sandi minimal harus terdiri dari 6 karakter.");
      return;
    }

    if (isRegistering && !cleanFullName) {
      showAuthAlert("Validasi Gagal", "Harap masukkan nama lengkap Anda.");
      return;
    }

    setLoading(true);
    try {
      if (isRegistering) {
        // ALUR DAFTAR (SIGN UP)
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password: cleanPassword,
          options: {
            data: {
              full_name: cleanFullName,
              callsign: cleanFullName,
              role: "customer",
            },
          },
        });

        if (error) {
          if (error.message.toLowerCase().includes("already registered")) {
            showAuthAlert(
              "Email Sudah Terdaftar",
              "Email ini sudah terdaftar. Silakan langsung masuk.",
              () => {
                setIsRegistering(false);
                setPassword("");
              }
            );
          } else {
            showAuthAlert("Pendaftaran Gagal", error.message);
          }
        } else {
          // Jika email confirmation aktif atau user baru dibuat
          const isEmailConfirmationRequired =
            data.user && !data.session && data.user.identities && data.user.identities.length > 0;

          if (isEmailConfirmationRequired) {
            showAuthAlert(
              "Pendaftaran Berhasil!",
              "Akun berhasil dibuat. Silakan periksa email Anda untuk konfirmasi sebelum masuk.",
              () => {
                setIsRegistering(false);
                setPassword("");
              }
            );
          } else {
            showAuthAlert(
              "Selamat Datang!",
              "Akun Anda berhasil didaftarkan. Anda dapat langsung masuk ke katalog Kecap Mringin.",
              () => {
                setIsRegistering(false);
              }
            );
          }
        }
      } else {
        // ALUR MASUK (SIGN IN)
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword,
        });

        if (error) {
          showAuthAlert("Gagal Masuk", error.message || "Email atau kata sandi tidak valid.");
        } else if (data.session) {
          // Sesi berhasil dibuat, Route Guard di _layout.tsx akan otomatis mengarahkan ke '/'
          router.replace("/");
        }
      }
    } catch (err: any) {
      showAuthAlert(
        "Koneksi Bermasalah",
        err.message || "Tidak dapat terhubung ke server Supabase. Pastikan koneksi internet aktif."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.cardWrapper}>
            {/* Header Brand */}
            <View style={styles.header}>
              <View style={styles.logoBadge}>
                <Text style={styles.logoBadgeText}>🥫 KECAP MRINGIN</Text>
              </View>
              <Text style={styles.title}>
                {isRegistering ? "Daftar Akun Baru" : "Selamat Datang"}
              </Text>
              <Text style={styles.subtitle}>
                {isRegistering
                  ? "Daftarkan diri Anda untuk memesan Kecap Mringin khas Blitar."
                  : "Masuk dengan kredensial akun Anda untuk mengakses katalog & riwayat pesanan."}
              </Text>
            </View>

            {/* Form Card */}
            <View style={styles.card}>
              {isRegistering && (
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>NAMA LENGKAP</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Contoh: Dava Arya"
                    placeholderTextColor="#9ca3af"
                    value={fullName}
                    onChangeText={setFullName}
                    autoCapitalize="words"
                    editable={!loading}
                  />
                </View>
              )}

              <View style={styles.inputGroup}>
                <Text style={styles.label}>ALAMAT EMAIL</Text>
                <TextInput
                  style={styles.input}
                  placeholder="nama@email.com"
                  placeholderTextColor="#9ca3af"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>KATA SANDI</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Minimal 6 karakter"
                  placeholderTextColor="#9ca3af"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!loading}
                />
              </View>

              {/* Action Button dengan Loading State */}
              <Pressable
                style={({ pressed }) => [
                  styles.submitButton,
                  loading && styles.buttonDisabled,
                  pressed && !loading && styles.buttonPressed,
                ]}
                onPress={handleAuth}
                disabled={loading}
              >
                {loading ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator size="small" color="#ffffff" />
                    <Text style={styles.submitButtonText}>
                      {isRegistering ? "Mendaftarkan..." : "Memverifikasi..."}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.submitButtonText}>
                    {isRegistering ? "Daftar Sekarang" : "Masuk ke Aplikasi"}
                  </Text>
                )}
              </Pressable>

              {/* Toggle Mode Sign In / Sign Up */}
              <Pressable
                style={styles.switchButton}
                onPress={() => {
                  setIsRegistering(!isRegistering);
                  setPassword("");
                }}
                disabled={loading}
              >
                <Text style={styles.switchButtonText}>
                  {isRegistering
                    ? "Sudah punya akun? Masuk di sini"
                    : "Belum punya akun? Daftar sebagai Pelanggan"}
                </Text>
              </Pressable>
            </View>

            {/* Note Keamanan */}
            <View style={styles.securityNote}>
              <Text style={styles.securityNoteText}>
                🔒 Sesi diamankan dengan enkripsi hardware (Expo SecureStore)
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#fef3c7",
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
  },
  cardWrapper: {
    maxWidth: 440,
    width: "100%",
    alignSelf: "center",
  },
  header: {
    alignItems: "center",
    marginBottom: 24,
  },
  logoBadge: {
    backgroundColor: "#78350f",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 12,
  },
  logoBadgeText: {
    color: "#fef3c7",
    fontWeight: "800",
    fontSize: 12,
    letterSpacing: 1,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: "#451a03",
    marginBottom: 8,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    color: "#78350f",
    textAlign: "center",
    lineHeight: 20,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 4,
    gap: 16,
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: "700",
    color: "#78350f",
    letterSpacing: 0.5,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#1f2937",
    backgroundColor: "#f9fafb",
  },
  submitButton: {
    backgroundColor: "#78350f",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonPressed: {
    backgroundColor: "#92400e",
  },
  submitButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  switchButton: {
    paddingVertical: 8,
    alignItems: "center",
  },
  switchButtonText: {
    color: "#92400e",
    fontSize: 13,
    fontWeight: "600",
  },
  securityNote: {
    marginTop: 20,
    alignItems: "center",
  },
  securityNoteText: {
    fontSize: 11,
    color: "#92400e",
    fontWeight: "500",
  },
});
