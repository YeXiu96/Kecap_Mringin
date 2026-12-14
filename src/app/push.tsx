import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { registerForPushNotificationsAsync } from '@/lib/notificationService';

const SAMPLE_PAYLOAD = JSON.stringify(
  {
    screen: '/local',
    orderId: 'ORD-771',
    discount: 99,
  },
  null,
  2
);

export default function PushTokenScreen() {
  const defaultProjectId =
    Constants?.expoConfig?.extra?.eas?.projectId ??
    Constants?.easConfig?.projectId ??
    '';

  const [projectIdInput, setProjectIdInput] = useState<string>(defaultProjectId);
  const [expoPushToken, setExpoPushToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>(
    'Belum terdaftar. Tekan tombol di bawah untuk mengambil ExponentPushToken.'
  );

  const handleRegister = async () => {
    setLoading(true);
    setErrorMessage(null);
    setStatusMessage('Memeriksa perangkat, saluran Android, dan izin...');
    try {
      const result = await registerForPushNotificationsAsync(projectIdInput);
      if (result.token) {
        setExpoPushToken(result.token);
        setStatusMessage('Terdaftar! Perangkat siap menerima remote push notification.');
      } else {
        setErrorMessage(result.error ?? 'Gagal mendapatkan token.');
        setStatusMessage(
          'Gagal mendapatkan token. Lihat detail kendala di bawah.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopyToken = async () => {
    if (!expoPushToken) return;
    await Clipboard.setStringAsync(expoPushToken);
    Alert.alert('Token Disalin', 'ExponentPushToken berhasil disalin ke clipboard.');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>Pendaftaran Remote Push Token</Text>
          <Text style={styles.status}>{statusMessage}</Text>

          <View style={styles.field}>
            <Text style={styles.label}>
              EAS Project ID (Opsional jika belum ada di app.json)
            </Text>
            <TextInput
              style={styles.input}
              value={projectIdInput}
              onChangeText={setProjectIdInput}
              placeholder="Contoh: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <Pressable
            hitSlop={8}
            style={({ pressed }) => [
              styles.primaryBtn,
              loading && styles.disabledBtn,
              pressed && !loading ? styles.pressedBtn : null,
            ]}
            disabled={loading}
            onPress={handleRegister}>
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.btnText}>Dapatkan ExponentPushToken</Text>
            )}
          </Pressable>

          {errorMessage && (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Kendala:</Text>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          {expoPushToken && (
            <View style={styles.tokenBox}>
              <Text style={styles.tokenLabel}>ExponentPushToken Anda:</Text>
              <Text selectable style={styles.tokenValue}>
                {expoPushToken}
              </Text>
              <Pressable
                hitSlop={8}
                style={({ pressed }) => [
                  styles.copyBtn,
                  pressed && styles.pressedBtn,
                ]}
                onPress={handleCopyToken}>
                <Text style={styles.btnText}>Salin Token</Text>
              </Pressable>
            </View>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>Uji di Expo Push Tool</Text>
          <Text style={styles.desc}>
            1. Salin token di atas.{'\n'}
            2. Buka https://expo.dev/notifications di browser.{'\n'}
            3. Tempelkan token, isi Judul & Isi pesan, lalu gunakan Data (JSON)
            berikut untuk menguji Codelab 3 (deep linking ke /local):
          </Text>
          <View style={styles.codeBlock}>
            <Text selectable style={styles.codeText}>
              {SAMPLE_PAYLOAD}
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 36,
    backgroundColor: '#F1F5F9',
    gap: 16,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  status: {
    fontSize: 13,
    lineHeight: 19,
    color: '#475569',
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  desc: {
    fontSize: 13,
    lineHeight: 20,
    color: '#475569',
  },
  primaryBtn: {
    backgroundColor: '#2563EB',
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyBtn: {
    backgroundColor: '#0F766E',
    minHeight: 44,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  pressedBtn: {
    opacity: 0.82,
  },
  btnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  errorTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B91C1C',
  },
  errorText: {
    fontSize: 12,
    lineHeight: 18,
    color: '#991B1B',
  },
  tokenBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
  tokenLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  tokenValue: {
    fontFamily: 'monospace',
    fontSize: 12,
    color: '#0F172A',
  },
  codeBlock: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    padding: 12,
  },
  codeText: {
    fontFamily: 'monospace',
    fontSize: 12,
    color: '#E2E8F0',
  },
});
