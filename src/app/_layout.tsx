import React, { useEffect } from 'react';
import { DarkTheme, DefaultTheme, ThemeProvider, Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { ActivityIndicator, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { setupForegroundNotificationHandler } from '@/lib/notificationService'; // MODUL 6 Tugas 1

SplashScreen.preventAutoHideAsync();

// MODUL 6: tampilkan banner walau aplikasi sedang dibuka (dipanggil sekali, di luar komponen)
setupForegroundNotificationHandler();

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { session, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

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
        <ActivityIndicator size="large" color="#78350f" />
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
            backgroundColor: '#78350f',
          },
          headerTintColor: '#ffffff',
          headerTitleStyle: {
            fontWeight: 'bold',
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
            title: "Katalog Kecap Mringin",
          }}
        />
        <Stack.Screen
          name="details"
          options={{
            title: "Detail Produk",
            headerBackTitle: "Kembali",
          }}
        />
        {/* TUGAS 1: halaman data dari External API (Apify) */}
        <Stack.Screen
          name="market"
          options={{
            title: "Produk Kecap Mringin",
            headerBackTitle: "Kembali",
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
    backgroundColor: '#fef3c7',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: '#78350f',
    fontWeight: '600',
  },
});