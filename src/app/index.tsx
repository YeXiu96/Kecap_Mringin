import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function HomeScreen() {
  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.scrollContent}>
        <View style={styles.wrapper}>
          <View style={styles.header}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>MODUL 6 • PUSH NOTIFICATION</Text>
            </View>
            <Text style={styles.title}>Notification Command Center</Text>
            <Text style={styles.subtitle}>
              Pilih salah satu menu di bawah ini untuk menguji notifikasi lokal,
              alarm harian (Codelab 1), pembatalan spesifik (Codelab 2), serta
              token push jarak jauh & perutean otomatis (Codelab 3).
            </Text>
          </View>

          <View style={styles.cardsGrid}>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconBox, styles.iconLocal]}>
                  <Text style={styles.iconEmoji}>🔔</Text>
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={styles.cardTag}>CODELAB 1 & 2</Text>
                  <Text style={styles.cardTitle}>
                    Local & Scheduled Notifications
                  </Text>
                </View>
              </View>
              <Text style={styles.cardDescription}>
                Uji notifikasi instan, timer 5 detik, pengingat makan siang harian
                berulang, dan pembatalan notifikasi tertentu menggunakan{' '}
                <Text style={styles.inlineCode}>notificationId</Text>.
              </Text>
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.localBtn,
                  pressed && styles.btnPressed,
                ]}
                onPress={() => router.push('/local')}>
                <Text style={styles.actionBtnText}>
                  Buka Codelab 1 & 2 →
                </Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconBox, styles.iconPush]}>
                  <Text style={styles.iconEmoji}>🚀</Text>
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={[styles.cardTag, styles.pushTag]}>
                    REMOTE PUSH & EXPO SERVICE
                  </Text>
                  <Text style={styles.cardTitle}>
                    Remote Push Notifications & Token
                  </Text>
                </View>
              </View>
              <Text style={styles.cardDescription}>
                Validasi perangkat fisik, konfigurasi Android Notification Channel,
                minta izin OS, serta dapatkan & salin{' '}
                <Text style={styles.inlineCode}>ExponentPushToken</Text>.
              </Text>
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.pushBtn,
                  pressed && styles.btnPressed,
                ]}
                onPress={() => router.push('/push')}>
                <Text style={styles.actionBtnText}>
                  Buka Remote Push & Token →
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.infoBox}>
            <Text style={styles.infoTitle}>
              🛰️ Codelab 3: Tactical Dispatcher Active
            </Text>
            <Text style={styles.infoText}>
              Pendengar siklus hidup notifikasi (Foreground, Background Tap, dan
              Cold-Start) aktif di root layout. Notifikasi dengan muatan{' '}
              <Text style={styles.code}>{`{"screen": "/local"}`}</Text> atau{' '}
              <Text style={styles.code}>{`{"screen": "/push"}`}</Text> akan
              otomatis mengarahkan Anda ke layar tujuan, atau kembali ke beranda
              jika tujuan tidak ditentukan.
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
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 40,
  },
  wrapper: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    gap: 18,
  },
  header: {
    gap: 8,
    marginBottom: 4,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeText: {
    color: '#1D4ED8',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
  },
  cardsGrid: {
    gap: 16,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    gap: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLocal: {
    backgroundColor: '#DBEAFE',
  },
  iconPush: {
    backgroundColor: '#CCFBF1',
  },
  iconEmoji: {
    fontSize: 22,
  },
  cardHeaderText: {
    flex: 1,
    gap: 2,
  },
  cardTag: {
    fontSize: 11,
    fontWeight: '800',
    color: '#2563EB',
    letterSpacing: 0.5,
  },
  pushTag: {
    color: '#0F766E',
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  cardDescription: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#475569',
  },
  inlineCode: {
    fontFamily: 'monospace',
    fontWeight: '700',
    color: '#0F172A',
  },
  actionBtn: {
    minHeight: 46,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  localBtn: {
    backgroundColor: '#2563EB',
  },
  pushBtn: {
    backgroundColor: '#0F766E',
  },
  btnPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  infoBox: {
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 6,
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  infoText: {
    fontSize: 13,
    lineHeight: 20,
    color: '#1E40AF',
  },
  code: {
    fontFamily: 'monospace',
    fontWeight: '700',
  },
});
