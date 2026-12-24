import React, { Component, ErrorInfo, ReactNode, useEffect } from "react";
import { DarkTheme, DefaultTheme, ThemeProvider, Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";

import { AnimatedSplashOverlay } from "@/components/animated-icon";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { useAppSync } from "@/hooks/use-app-sync";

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
  const router = useRouter();
  useAppSync(session?.user.id);

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === "(auth)";

    if (!session && !inAuthGroup) {
      router.replace("/(auth)/login" as any);
    } else if (session && profile?.isActive && inAuthGroup) {
      router.replace("/" as any);
    }
  }, [session, profile?.isActive, isLoading, segments, router]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3D1700" />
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
            backgroundColor: "#3D1700",
          },
          headerTintColor: "#ffffff",
          headerTitleStyle: {
            fontWeight: "800",
            fontSize: 17,
          },
          headerTitleAlign: "center",
        }}
      >
        <Stack.Screen name="(auth)/login" options={{ headerShown: false }} />
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="owner/products" options={{ headerShown: false }} />
        <Stack.Screen name="owner/handover" options={{ headerShown: false }} />
        <Stack.Screen name="notes/create" options={{ headerShown: false }} />
        <Stack.Screen name="notes/index" options={{ headerShown: false }} />
        <Stack.Screen name="notes/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="settlements/index" options={{ headerShown: false }} />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <RootLayoutNav />
      </AuthProvider>
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: "#F8F6F1",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: "#3D1700",
    fontWeight: "700",
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#3D1700",
    textAlign: "center",
  },
  errorSubtitle: {
    fontSize: 14,
    color: "#5C4B40",
    textAlign: "center",
    lineHeight: 20,
  },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: "#3D1700",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
  },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  secondaryBtnText: {
    color: "#8B3A1A",
    fontWeight: "700",
    fontSize: 14,
  },
});
