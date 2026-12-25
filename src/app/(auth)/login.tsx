import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, WireframeTheme } from "@/constants/theme";
import { supabase } from "@/lib/supabase";

const C = WireframeTheme.colors;

function showAuthAlert(title: string, message: string, onOk?: () => void) {
  if (process.env.EXPO_OS === "web") {
    if (typeof window !== "undefined") window.alert(`${title}\n\n${message}`);
    if (onOk) onOk();
  } else {
    Alert.alert(title, message, [{ text: "OK", onPress: onOk }]);
  }
}

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
      setErrorMessage("Kata sandi minimal 6 karakter.");
      return;
    }
    if (isRegistering && !cleanFullName) {
      setErrorMessage("Harap masukkan nama lengkap Anda.");
      return;
    }

    setLoading(true);
    try {
      if (isRegistering) {
        const { error } = await supabase.auth.signUp({
          email: cleanEmail,
          password: cleanPassword,
          options: {
            data: {
              full_name: cleanFullName,
              callsign: cleanFullName,
              role: "sales",
            },
          },
        });
        if (error) {
          setErrorMessage(error.message);
        } else {
          showAuthAlert(
            "Pendaftaran Berhasil",
            "Akun sales berhasil dibuat. Minta Owner mengaktifkan akun Anda sebelum mulai mencatat nota.",
            () => {
              setIsRegistering(false);
              setPassword("");
            }
          );
        }
      } else {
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
      setErrorMessage(err?.message || "Tidak dapat terhubung ke server Supabase.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenFrame>
      <View style={s.topBanner}>
        <View style={s.logoCircle}>
          <AppIcon name="bottle" size={24} color={C.onPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.appTitle}>Nota Sales Mringin</Text>
          <Text style={s.appSubtitle}>Catatan distribusi &amp; setoran kecap</Text>
        </View>
      </View>

      <SheetBody>
        <KeyboardAvoidingView
          behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={s.scrollContent}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={s.card}>
              <View style={s.tabRow}>
                <Pressable
                  onPress={() => {
                    setIsRegistering(false);
                    setErrorMessage(null);
                  }}
                  style={[s.tabBtn, !isRegistering && s.tabBtnActive]}
                >
                  <Text style={[s.tabText, !isRegistering && s.tabTextActive]}>Masuk</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setIsRegistering(true);
                    setErrorMessage(null);
                  }}
                  style={[s.tabBtn, isRegistering && s.tabBtnActive]}
                >
                  <Text style={[s.tabText, isRegistering && s.tabTextActive]}>Daftar Sales</Text>
                </Pressable>
              </View>

              <Text style={s.cardTitle}>
                {isRegistering ? "Daftar Akun Sales" : "Masuk ke Akun Sales"}
              </Text>
              <Text style={s.cardSub}>
                {isRegistering
                  ? "Setelah mendaftar, akun perlu diaktifkan oleh Owner gudang."
                  : "Gunakan email yang sudah didaftarkan owner."}
              </Text>

              {errorMessage ? (
                <View style={s.errorBox}>
                  <AppIcon name="warning" size={16} color={C.error} />
                  <Text style={s.errorText}>{errorMessage}</Text>
                </View>
              ) : null}

              {isRegistering && (
                <View style={s.fieldGroup}>
                  <Text style={s.label}>Nama Lengkap</Text>
                  <View style={s.inputShell}>
                    <View style={s.inputBadge}>
                      <AppIcon name="person" size={16} color={C.primary} />
                    </View>
                    <TextInput
                      style={s.input}
                      placeholder="Contoh: Mas Hendra"
                      placeholderTextColor={C.muted}
                      value={fullName}
                      onChangeText={setFullName}
                      editable={!loading}
                    />
                  </View>
                </View>
              )}

              <View style={s.fieldGroup}>
                <Text style={s.label}>Email</Text>
                <View style={s.inputShell}>
                  <View style={s.inputBadge}>
                    <AppIcon name="mail" size={16} color={C.primary} />
                  </View>
                  <TextInput
                    style={s.input}
                    placeholder="sales@mringin.id"
                    placeholderTextColor={C.muted}
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    editable={!loading}
                  />
                </View>
              </View>

              <View style={s.fieldGroup}>
                <Text style={s.label}>Kata Sandi</Text>
                <View style={s.inputShell}>
                  <View style={[s.inputBadge, { backgroundColor: C.warningBg }]}>
                    <AppIcon name="lock" size={16} color={C.onWarning} />
                  </View>
                  <TextInput
                    style={s.input}
                    placeholder="Minimal 6 karakter"
                    placeholderTextColor={C.muted}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    editable={!loading}
                  />
                  <Pressable onPress={() => setShowPassword((prev) => !prev)} style={s.eyeBtn}>
                    <AppIcon name={showPassword ? "eye-off" : "eye"} size={18} color={C.muted} />
                  </Pressable>
                </View>
              </View>
            </View>

            <View style={s.footerArea}>
              <Pressable
                onPress={handleAuth}
                disabled={loading}
                style={({ pressed }) => [
                  s.submitBtn,
                  loading && { opacity: 0.65 },
                  pressed && !loading && { opacity: 0.88 },
                ]}
              >
                {loading ? (
                  <ActivityIndicator color={C.onPrimary} />
                ) : (
                  <Text style={s.submitText}>
                    {isRegistering ? "Daftar Akun Sales" : "Masuk"}
                  </Text>
                )}
              </Pressable>
              <Text style={s.helperText}>
                Lupa kata sandi? Hubungi Owner gudang.
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SheetBody>
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  topBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingTop: process.env.EXPO_OS === "ios" ? 56 : 28,
    paddingBottom: 28,
    paddingHorizontal: 20,
    backgroundColor: C.primary,
  },
  logoCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.18)",
    justifyContent: "center",
    alignItems: "center",
  },
  appTitle: {
    color: C.onPrimary,
    fontSize: 21,
    fontFamily: FontFamily.headingExtraBold,
  },
  appSubtitle: {
    color: "rgba(255,255,255,0.84)",
    fontSize: 13,
    fontFamily: FontFamily.bodyRegular,
    marginTop: 2,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "space-between",
    padding: 18,
    paddingBottom: 30,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 14,
  },
  tabRow: {
    flexDirection: "row",
    backgroundColor: C.surface,
    borderRadius: 9999,
    padding: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9999,
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: C.primary,
  },
  tabText: {
    fontSize: 13,
    fontFamily: FontFamily.headingSemiBold,
    color: C.muted,
  },
  tabTextActive: {
    color: C.onPrimary,
    fontFamily: FontFamily.headingBold,
  },
  cardTitle: {
    fontSize: 19,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  cardSub: {
    fontSize: 13,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    lineHeight: 19,
    marginTop: -6,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.errorBg,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    flex: 1,
    color: C.error,
    fontSize: 13,
    fontFamily: FontFamily.bodySemiBold,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  inputShell: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.surface,
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 10,
  },
  inputBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: C.primaryContainer,
    justifyContent: "center",
    alignItems: "center",
  },
  input: {
    flex: 1,
    fontSize: 14,
    fontFamily: FontFamily.bodyRegular,
    color: C.onSurface,
    paddingVertical: 8,
  },
  eyeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  footerArea: {
    marginTop: 28,
    gap: 12,
  },
  submitBtn: {
    backgroundColor: C.primary,
    borderRadius: 9999,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  submitText: {
    color: C.onPrimary,
    fontSize: 15,
    fontFamily: FontFamily.headingBold,
  },
  helperText: {
    textAlign: "center",
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
  },
});
