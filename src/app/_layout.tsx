import React, { useEffect } from 'react';
import { DarkTheme, DefaultTheme, ThemeProvider, Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { ActivityIndicator, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { useOrderSync } from '@/hooks/use-order-sync';

SplashScreen.preventAutoHideAsync();

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { session, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  useOrderSync(session?.user.id);

  // TUGAS 4: Route Protection Guards
  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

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
            backgroundColor: '#3D1700',
          },
          headerTintColor: '#ffffff',
          headerTitleStyle: {
            fontWeight: '800',
            fontSize: 17,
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
        {/* FITUR RIWAYAT PESANAN */}
        <Stack.Screen
          name="orders"
          options={{
            headerShown: false,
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
