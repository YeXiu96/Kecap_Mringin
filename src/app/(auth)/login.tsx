import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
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
import { AppTheme } from "@/constants/appTheme";
import { MRINGIN_LOGO_IMAGE } from "@/constants/productImages";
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAuth = async () => {
    setErrorMessage(null);
    const cleanEmail = email.trim();
    const cleanPassword = password.trim();
    const cleanFullName = fullName.trim();

    if (!cleanEmail || !cleanPassword) {
      setErrorMessage("Harap masukkan email dan kata sandi.");
      return;
    }

    if (cleanPassword.length < 6) {
      setErrorMessage("Kata sandi minimal harus terdiri dari 6 karakter.");
      return;
    }

    if (isRegistering && !cleanFullName) {
      setErrorMessage("Harap masukkan nama lengkap Anda.");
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
            setErrorMessage("Email ini sudah terdaftar. Silakan langsung masuk.");
            setIsRegistering(false);
            setPassword("");
          } else {
            setErrorMessage(error.message);
          }
        } else {
          const isEmailConfirmationRequired =
            data.user && !data.session && data.user.identities && data.user.identities.length > 0;

          if (isEmailConfirmationRequired) {
            showAuthAlert(
              "Pendaftaran Berhasil!",
              "Akun sales berhasil dibuat dengan status nonaktif. Silakan verifikasi email (jika diminta) lalu tunggu aktivasi dari Owner.",
              () => {
                setIsRegistering(false);
                setPassword("");
              }
            );
          } else {
            showAuthAlert(
              "Pendaftaran Berhasil!",
              "Akun sales Anda terdaftar dengan status nonaktif. Hubungi Owner untuk mengaktifkan akun sebelum mulai mencatat nota.",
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
          setErrorMessage(error.message || "Email atau kata sandi tidak valid.");
        } else if (data.session) {
          router.replace("/");
        }
      }
    } catch (err: any) {
      setErrorMessage(
        err.message || "Tidak dapat terhubung ke server Supabase. Pastikan koneksi internet aktif."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.pageWrapper}>
      <SafeAreaView style={styles.mobileFrame}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.containerBox}>
            {/* Brand Header */}
            <View style={styles.header}>
              <View style={styles.brandIconCircle}>
                <Image
                  source={MRINGIN_LOGO_IMAGE}
                  style={styles.brandLogoImg}
                  resizeMode="cover"
                />
              </View>
              <Text style={styles.brandTitle}>KECAP MRINGIN</Text>
              <Text style={styles.brandTagline}>Cita Rasa Warisan Nusantara Sejak 1980</Text>
            </View>

            {/* Auth Card */}
            <View style={styles.card}>
              {/* Segmented Tab Pill */}
              <View style={styles.tabContainer}>
                <Pressable
                  style={[styles.tabButton, !isRegistering && styles.tabButtonActive]}
                  onPress={() => {
                    setIsRegistering(false);
                    setErrorMessage(null);
                  }}
                >
                  <Text style={[styles.tabText, !isRegistering && styles.tabTextActive]}>
                    Masuk
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.tabButton, isRegistering && styles.tabButtonActive]}
                  onPress={() => {
                    setIsRegistering(true);
                    setErrorMessage(null);
                  }}
                >
                  <Text style={[styles.tabText, isRegistering && styles.tabTextActive]}>
                    Daftar Baru
                  </Text>
                </Pressable>
              </View>

              {/* Error Banner */}
              {errorMessage && (
                <View style={styles.errorBox}>
                  <Text style={styles.errorIcon}>⚠️</Text>
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              )}

              {/* Form Input Fields */}
              {isRegistering && (
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>NAMA LENGKAP</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Contoh: Budi Santoso"
                    placeholderTextColor={AppTheme.colors.textMuted}
                    value={fullName}
                    onChangeText={setFullName}
                    autoCapitalize="words"
                    editable={!loading}
                  />
                </View>
              )}

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>ALAMAT EMAIL</Text>
                <TextInput
                  style={styles.input}
                  placeholder="nama@email.com"
                  placeholderTextColor={AppTheme.colors.textMuted}
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>KATA SANDI</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Minimal 6 karakter"
                  placeholderTextColor={AppTheme.colors.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!loading}
                />
              </View>

              {/* Submit Button with Interactive Feedback */}
              <Pressable
                style={({ pressed }) => [
                  styles.submitBtn,
                  loading && styles.submitBtnDisabled,
                  pressed && !loading && styles.submitBtnPressed,
                ]}
                onPress={handleAuth}
                disabled={loading}
              >
                {loading ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.submitBtnText}>
                      {isRegistering ? "Mendaftarkan..." : "Memverifikasi..."}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.submitBtnText}>
                    {isRegistering ? "Daftar Sebagai Pelanggan" : "Otentikasi & Masuk"}
                  </Text>
                )}
              </Pressable>
            </View>

            {/* Footer Security Badge */}
            <View style={styles.securityBadge}>
              <Text style={styles.securityText}>
                🔐 Sesi terenkripsi hardware via <Text style={{ fontWeight: "700" }}>Expo SecureStore</Text> & Supabase Auth
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </View>
  );
}

const styles = StyleSheet.create({
  pageWrapper: {
    flex: 1,
    backgroundColor: "#1F150E",
    alignItems: "center",
  },
  mobileFrame: {
    width: "100%",
    maxWidth: 480,
    flex: 1,
    backgroundColor: AppTheme.colors.bg,
    ...Platform.select({
      web: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 24,
      },
      default: {},
    }),
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
  },
  containerBox: {
    maxWidth: 420,
    width: "100%",
    alignSelf: "center",
  },
  header: {
    alignItems: "center",
    marginBottom: 24,
  },
  brandIconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "#D97706",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
    ...AppTheme.shadows.md,
  },
  brandLogoImg: {
    width: "100%",
    height: "100%",
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: "900",
    color: AppTheme.colors.primary,
    letterSpacing: 1.5,
  },
  brandTagline: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
    marginTop: 4,
  },
  card: {
    backgroundColor: AppTheme.colors.surface,
    borderRadius: AppTheme.radius.xl,
    padding: 24,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    ...AppTheme.shadows.lg,
    gap: 16,
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: AppTheme.colors.bgSubtle,
    borderRadius: AppTheme.radius.md,
    padding: 4,
    marginBottom: 4,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: AppTheme.radius.sm,
  },
  tabButtonActive: {
    backgroundColor: AppTheme.colors.surface,
    ...AppTheme.shadows.sm,
  },
  tabText: {
    fontSize: 14,
    fontWeight: "600",
    color: AppTheme.colors.textSecondary,
  },
  tabTextActive: {
    color: AppTheme.colors.primary,
    fontWeight: "800",
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: AppTheme.colors.dangerBg,
    borderWidth: 1,
    borderColor: AppTheme.colors.dangerBorder,
    borderRadius: AppTheme.radius.sm,
    padding: 12,
    gap: 8,
  },
  errorIcon: {
    fontSize: 16,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: AppTheme.colors.danger,
    fontWeight: "600",
    lineHeight: 18,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: AppTheme.colors.textSecondary,
    letterSpacing: 0.8,
  },
  input: {
    borderWidth: 1.5,
    borderColor: AppTheme.colors.border,
    borderRadius: AppTheme.radius.md,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 15,
    color: AppTheme.colors.textPrimary,
    backgroundColor: AppTheme.colors.surfaceAlt,
  },
  submitBtn: {
    backgroundColor: AppTheme.colors.primary,
    paddingVertical: 15,
    borderRadius: AppTheme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
    ...AppTheme.shadows.md,
  },
  submitBtnPressed: {
    backgroundColor: AppTheme.colors.primaryLight,
    transform: [{ scale: 0.98 }],
  },
  submitBtnDisabled: {
    opacity: 0.7,
  },
  submitBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  securityBadge: {
    marginTop: 20,
    alignItems: "center",
    paddingHorizontal: 12,
  },
  securityText: {
    fontSize: 11,
    color: AppTheme.colors.textMuted,
    textAlign: "center",
    lineHeight: 16,
  },
});
