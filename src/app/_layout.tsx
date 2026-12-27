import React, { Component, ErrorInfo, ReactNode, useEffect } from "react";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { DarkTheme, DefaultTheme, ThemeProvider, Stack, usePathname, useRouter, useSegments } from "expo-router";
import { useFonts } from "expo-font";
import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
} from "@expo-google-fonts/poppins";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { ActivityIndicator, BackHandler, Platform, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";

import { AnimatedSplashOverlay } from "@/components/animated-icon";
import { FontFamily, WireframeTheme } from "@/constants/theme";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { useAppSync } from "@/hooks/use-app-sync";
import {
  ensureDailySettlementReminder,
  registerForPushNotificationsAsync,
  resolveNotificationTargetRoute,
  saveMyPushToken,
  setupAndroidNotificationChannel,
} from "@/lib/notificationService";

const C = WireframeTheme.colors;

SplashScreen.preventAutoHideAsync();

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || "Terjadi kesalahan tak terduga." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn("AppErrorBoundary:", error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.loadingContainer}>
          <Text style={styles.errorTitle}>Aplikasi mengalami kendala</Text>
          <Text style={styles.errorSubtitle}>{this.state.message}</Text>
          <Pressable
            onPress={() => this.setState({ hasError: false, message: "" })}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Muat Ulang Tampilan</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { session, profile, isLoading, refreshProfile, signOut } = useAuth();
  const segments = useSegments();
  const pathname = usePathname();
  const router = useRouter();
  const [fontsLoaded, fontError] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
  });

  useAppSync(session?.user.id);

  // Modul 6: Siklus hidup notifikasi & registrasi FCM otomatis setelah login
  useEffect(() => {
    if (Platform.OS === "web") return;

    void setupAndroidNotificationChannel();

    if (session && profile?.isActive) {
      void registerForPushNotificationsAsync().then((res) => {
        if (res.token) {
          console.log("ExponentPushToken aktif:", res.token);
          void saveMyPushToken(res.token);
        }
      });
      if (profile.role === "sales") {
        void ensureDailySettlementReminder();
      }
    }

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      const target = resolveNotificationTargetRoute(response);
      if (target && session && profile?.isActive) {
        router.push(target as any);
      }
    });

    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      console.log("Notifikasi foreground diterima:", notification.request.content.title);
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const target = resolveNotificationTargetRoute(response);
      if (target && session && profile?.isActive) {
        router.push(target as any);
      }
    });

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, [session, profile?.isActive, profile?.role, router]);

  // Navigasi tombol Back HP ala WhatsApp: dari halaman non-home kembali ke beranda, bukan keluar aplikasi
  useEffect(() => {
    if (Platform.OS !== "android") return;

    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const inAuthGroup = segments[0] === "(auth)";
      if (inAuthGroup || pathname === "/") {
        return false; // Izinkan keluar aplikasi hanya saat di Beranda atau Login
      }
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace("/");
      }
      return true;
    });

    return () => sub.remove();
  }, [pathname, segments, router]);

  useEffect(() => {
    if (isLoading || (!fontsLoaded && !fontError)) return;

    const firstSegment = segments[0];
    const inAuthGroup = firstSegment === "(auth)";

    if (!session && !inAuthGroup) {
      router.replace("/(auth)/login");
    } else if (session && profile?.isActive && inAuthGroup) {
      router.replace("/");
    } else if (session && profile?.isActive) {
      if (profile.role === "sales" && firstSegment === "owner") {
        router.replace("/");
      } else if (profile.role === "owner" && firstSegment === "sales") {
        router.replace("/");
      }
    }
  }, [session, profile?.isActive, profile?.role, isLoading, fontsLoaded, fontError, segments, router]);

  if (isLoading || (!fontsLoaded && !fontError)) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={C.primary} />
        <Text style={styles.loadingText}>Memeriksa status autentikasi...</Text>
      </View>
    );
  }

  if (session && profile && !profile.isActive) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.errorTitle}>Akun Menunggu Aktivasi</Text>
        <Text style={styles.errorSubtitle}>
          Akun sales ({profile.fullName}) belum diaktifkan oleh Owner. Hubungi Owner untuk mengaktifkan akun Anda.
        </Text>
        <Pressable onPress={() => void refreshProfile()} style={styles.primaryBtn}>
          <Text style={styles.primaryBtnText}>Cek Status Aktivasi</Text>
        </Pressable>
        <Pressable onPress={() => void signOut()} style={styles.secondaryBtn}>
          <Text style={styles.secondaryBtnText}>Keluar Akun</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: C.card,
          },
          headerTintColor: C.onSurface,
          headerTitleStyle: {
            fontFamily: FontFamily.headingExtraBold,
            fontSize: 17,
          },
          headerTitleAlign: "center",
        }}
      >
        <Stack.Screen name="(auth)/login" options={{ headerShown: false }} />
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
        <Stack.Screen name="owner/products" options={{ headerShown: false }} />
        <Stack.Screen name="owner/accounts" options={{ headerShown: false }} />
        <Stack.Screen name="owner/handover" options={{ headerShown: false }} />
        <Stack.Screen name="owner/handover-stock" options={{ headerShown: false }} />
        <Stack.Screen name="owner/history" options={{ headerShown: false }} />
        <Stack.Screen name="sales/pickup" options={{ headerShown: false }} />
        <Stack.Screen name="sales/stores" options={{ headerShown: false }} />
        <Stack.Screen name="notes/create" options={{ headerShown: false }} />
        <Stack.Screen name="notes/index" options={{ headerShown: false }} />
        <Stack.Screen name="notes/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="settlements/index" options={{ headerShown: false }} />
        <Stack.Screen name="settlements/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="settlements/discrepancy" options={{ headerShown: false }} />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <BottomSheetModalProvider>
        <AppErrorBoundary>
          <AuthProvider>
            <RootLayoutNav />
          </AuthProvider>
        </AppErrorBoundary>
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: C.surface,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: C.onSurface,
    fontFamily: FontFamily.bodySemiBold,
  },
  errorTitle: {
    fontSize: 18,
    color: C.onSurface,
    fontFamily: FontFamily.headingExtraBold,
    textAlign: "center",
  },
  errorSubtitle: {
    fontSize: 14,
    color: C.muted,
    fontFamily: FontFamily.bodyRegular,
    textAlign: "center",
    lineHeight: 20,
  },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: C.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: WireframeTheme.radius.lg,
  },
  primaryBtnText: {
    color: C.onPrimary,
    fontFamily: FontFamily.headingBold,
    fontSize: 14,
  },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  secondaryBtnText: {
    color: C.error,
    fontFamily: FontFamily.headingBold,
    fontSize: 14,
  },
});
