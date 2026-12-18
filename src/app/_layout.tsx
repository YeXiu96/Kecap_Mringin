import React, { useCallback, useEffect, useRef } from 'react';
import { DarkTheme, DefaultTheme, ThemeProvider, Stack, useRouter, useSegments } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { ActivityIndicator, Platform, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import {
  ResolvedNotificationRoute,
  resolveNotificationRoute,
  setupForegroundNotificationHandler,
} from '@/lib/notificationService'; // MODUL 6

SplashScreen.preventAutoHideAsync();

// MODUL 6: tampilkan banner walau aplikasi sedang dibuka (dipanggil sekali, di luar komponen)
setupForegroundNotificationHandler();

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { session, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const handledNotificationIdRef = useRef<string | null>(null);
  const pendingRouteRef = useRef<ResolvedNotificationRoute | null>(null);

  const navigateToTarget = useCallback(
    (target: ResolvedNotificationRoute) => {
      if (target.params) {
        router.push({ pathname: target.pathname, params: target.params } as any);
      } else {
        router.push(target.pathname as any);
      }
    },
    [router],
  );

  const handleNotificationResponse = useCallback(
    (response: Notifications.NotificationResponse | null, source: 'cold-start' | 'tap') => {
      if (!response) return;

      const notificationId = response.notification.request.identifier;
      if (handledNotificationIdRef.current === notificationId) return;
      handledNotificationIdRef.current = notificationId;

      const data = response.notification.request.content.data as Record<string, unknown> | undefined;
      console.log(`[Notification ${source}] payload:`, data);

      const target = resolveNotificationRoute(data);
      if (!isLoading && session) {
        navigateToTarget(target);
      } else {
        pendingRouteRef.current = target;
      }
    },
    [isLoading, session, navigateToTarget],
  );

  // MODUL 6: Siklus hidup notifikasi (Foreground, Background Tap, Cold-Start) & Deep Linking
  useEffect(() => {
    if (Platform.OS === 'web') return;

    // 1. Penanganan Cold-Start (aplikasi dibuka dari kondisi tertutup/killed via notifikasi)
    Notifications.getLastNotificationResponseAsync().then((response) => {
      handleNotificationResponse(response, 'cold-start');
    });

    // 2. Pendengar kedatangan notifikasi di Latar Depan (Foreground)
    const notificationListener = Notifications.addNotificationReceivedListener((notification) => {
      console.log('[Notification foreground] received:', notification.request.content);
    });

    // 3. Pendengar interaksi ketukan notifikasi di baki sistem (Background / Foreground tap)
    const responseListener = Notifications.addNotificationResponseReceivedListener((response) => {
      handleNotificationResponse(response, 'tap');
    });

    // 4. Pembersihan langganan agar tidak terjadi memory leak / zombie listener
    return () => {
      notificationListener.remove();
      responseListener.remove();
    };
  }, [handleNotificationResponse]);

  // Eksekusi deep-link tertunda setelah sesi autentikasi siap
  useEffect(() => {
    if (isLoading || !session || !pendingRouteRef.current) return;
    const inAuthGroup = (segments[0] as string) === '(auth)';
    if (inAuthGroup) return;

    const target = pendingRouteRef.current;
    pendingRouteRef.current = null;
    navigateToTarget(target);
  }, [isLoading, session, segments, navigateToTarget]);

  // TUGAS 4: Route Protection Guards
  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = (segments[0] as string) === '(auth)';

    if (!session && !inAuthGroup) {
      // User belum login mencoba akses area privat -> arahkan ke login
      router.replace('/(auth)/login' as any);
    } else if (session && inAuthGroup) {
      // User sudah login tapi berada di halaman login -> arahkan ke markas / halaman utama
      router.replace('/' as any);
    }
  }, [session, isLoading, segments, router]);

  // Loading state saat verifikasi sesi startup (mencegah flicker layar)
  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3D1700" />
        <Text style={styles.loadingText}>Memeriksa status autentikasi...</Text>
      </View>
    );
  }

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: '#2E1508',
          },
          headerTintColor: '#ffffff',
          headerTitleStyle: {
            fontWeight: '800',
            fontSize: 16,
          },
          headerTitleAlign: 'center',
        }}
      >
        <Stack.Screen
          name="(auth)/login"
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="index"
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="details"
          options={{
            headerShown: false,
          }}
        />
        {/* TUGAS 1: halaman data dari External API (Apify) */}
        <Stack.Screen
          name="market"
          options={{
            headerShown: false,
          }}
        />
        {/* Riwayat Pesanan */}
        <Stack.Screen
          name="orders"
          options={{
            headerShown: false,
          }}
        />
        {/* MODUL 5: Kamera Dokumentasi Sales & Catatan Bon */}
        <Stack.Screen
          name="camera"
          options={{
            title: "Dokumentasi Sales & Bon",
            headerBackTitle: "Kembali",
          }}
        />
        {/* MODUL 5: Lokasi GPS Mitra Sales */}
        <Stack.Screen
          name="location"
          options={{
            title: "Lokasi Mitra & GPS",
            headerBackTitle: "Kembali",
          }}
        />
        {/* MODUL 5: Pemilih Berkas PO & Dokumen Mitra */}
        <Stack.Screen
          name="document"
          options={{
            title: "Berkas PO Mitra",
            headerBackTitle: "Kembali",
          }}
        />
        {/* MODUL 5 (Out-of-Module): Info Perangkat, Haptics & Sharing */}
        <Stack.Screen
          name="device"
          options={{
            title: "Info & Akses Perangkat",
            headerBackTitle: "Kembali",
          }}
        />
        {/* MODUL 6 Tugas 1: Notifikasi lokal & terjadwal */}
        <Stack.Screen
          name="local"
          options={{
            title: "Pengingat Toko",
            headerBackTitle: "Kembali",
          }}
        />
        {/* MODUL 6 Tugas 2: Pendaftaran token push */}
        <Stack.Screen
          name="push"
          options={{
            title: "Token Push",
            headerBackTitle: "Kembali",
          }}
        />
        {/* MODUL 6 Tugas 3: Pengujian push jarak jauh via Expo Push API */}
        <Stack.Screen
          name="push-test"
          options={{
            title: "Uji Push Jarak Jauh",
            headerBackTitle: "Kembali",
          }}
        />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: '#F8F6F1',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: '#3D1700',
    fontWeight: '700',
  },
});