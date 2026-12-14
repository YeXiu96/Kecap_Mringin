import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  clearAllReminders,
  completeMissionAndCancelAlert,
  scheduleDailyLunchReminder,
  scheduleFiveSecondNotification,
  scheduleStudySessionReminder,
  triggerInstantNotification,
} from '@/lib/notificationService';

export default function LocalNotificationsScreen() {
  const [lastScheduledId, setLastScheduledId] = useState<string>('');
  const [studyNotificationId, setStudyNotificationId] = useState<string>('');
  const [dailyHour, setDailyHour] = useState<string>('12');
  const [dailyMinute, setDailyMinute] = useState<string>('0');

  const handleInstant = async () => {
    const id = await triggerInstantNotification();
    if (id) setLastScheduledId(id);
  };

  const handleFiveSeconds = async () => {
    const id = await scheduleFiveSecondNotification();
    if (id) {
      setLastScheduledId(id);
      Alert.alert('Timer Dimulai', `Notifikasi akan muncul dalam 5 detik.\nID: ${id}`);
    }
  };

  const handleDailyLunch = async () => {
    const parsedHour = Number.parseInt(dailyHour, 10);
    const parsedMinute = Number.parseInt(dailyMinute, 10);

    if (
      Number.isNaN(parsedHour) ||
      parsedHour < 0 ||
      parsedHour > 23 ||
      Number.isNaN(parsedMinute) ||
      parsedMinute < 0 ||
      parsedMinute > 59
    ) {
      Alert.alert('Input Tidak Valid', 'Jam harus 0-23 dan menit harus 0-59.');
      return;
    }

    const id = await scheduleDailyLunchReminder(parsedHour, parsedMinute);
    if (id) {
      setLastScheduledId(id);
      Alert.alert(
        'Alarm Harian Terjadwal',
        `Pengingat makan siang harian dijadwalkan pukul ${String(parsedHour).padStart(
          2,
          '0'
        )}:${String(parsedMinute).padStart(2, '0')}.\nID: ${id}`
      );
    }
  };

  const handleScheduleStudy = async () => {
    const id = await scheduleStudySessionReminder(30 * 60);
    if (id) {
      setStudyNotificationId(id);
      setLastScheduledId(id);
      Alert.alert(
        'Sesi Belajar Dijadwalkan',
        `Pengingat 30 menit disimpan.\nnotificationId: ${id}`
      );
    }
  };

  const handleCompleteMission = async () => {
    await completeMissionAndCancelAlert(studyNotificationId);
    setStudyNotificationId('');
  };

  const handleClearAll = async () => {
    await clearAllReminders();
    setLastScheduledId('');
    setStudyNotificationId('');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.container}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Pemicu Lokal Dasar</Text>
          <Pressable
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressedBtn]}
            onPress={handleInstant}>
            <Text style={styles.btnText}>Kirim Notifikasi Instan (trigger: null)</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressedBtn]}
            onPress={handleFiveSeconds}>
            <Text style={styles.btnText}>Jadwalkan Timer 5 Detik</Text>
          </Pressable>
        </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Codelab 1: Repeating Daily Alarm</Text>
        <Text style={styles.sectionDesc}>
          Menggunakan <Text style={styles.code}>SchedulableTriggerInputTypes.DAILY</Text>{' '}
          untuk menjadwalkan pengingat makan siang setiap hari pada jam tertentu.
        </Text>
        <View style={styles.timeRow}>
          <View style={styles.timeField}>
            <Text style={styles.label}>Jam (0-23)</Text>
            <TextInput
              style={styles.input}
              value={dailyHour}
              onChangeText={setDailyHour}
              keyboardType="number-pad"
              maxLength={2}
            />
          </View>
          <View style={styles.timeField}>
            <Text style={styles.label}>Menit (0-59)</Text>
            <TextInput
              style={styles.input}
              value={dailyMinute}
              onChangeText={setDailyMinute}
              keyboardType="number-pad"
              maxLength={2}
            />
          </View>
        </View>
        <Pressable
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressedBtn]}
          onPress={handleDailyLunch}>
          <Text style={styles.btnText}>Jadwalkan Daily Lunch Reminder</Text>
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Codelab 2: Misi Dibatalkan!</Text>
        <Text style={styles.sectionDesc}>
          Simpan <Text style={styles.code}>notificationId</Text> saat menjadwalkan
          pengingat belajar 30 menit, lalu batalkan hanya notifikasi tersebut saat misi
          selesai lebih awal.
        </Text>
        <Pressable
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressedBtn]}
          onPress={handleScheduleStudy}>
          <Text style={styles.btnText}>Jadwalkan Sesi Belajar (30 Menit)</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.warningBtn,
            !studyNotificationId && styles.disabledBtn,
            pressed && studyNotificationId ? styles.pressedBtn : null,
          ]}
          disabled={!studyNotificationId}
          onPress={handleCompleteMission}>
          <Text style={styles.btnText}>Complete Mission & Cancel Alert</Text>
        </Pressable>
        <Text style={styles.idText}>
          Study Notification ID: {studyNotificationId || '(belum ada)'}
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Manajemen Antrean Notifikasi</Text>
        <Text style={styles.idText}>
          ID Terakhir: {lastScheduledId || '(belum ada notifikasi terjadwal)'}
        </Text>
        <Pressable
          style={({ pressed }) => [styles.dangerBtn, pressed && styles.pressedBtn]}
          onPress={handleClearAll}>
          <Text style={styles.btnText}>Hapus Semua Pengingat (Clear All)</Text>
        </Pressable>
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
  section: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  sectionDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: '#475569',
  },
  code: {
    fontFamily: 'monospace',
    fontWeight: '700',
    color: '#1D4ED8',
  },
  timeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  timeField: {
    flex: 1,
    gap: 4,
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
    paddingVertical: 8,
    fontSize: 15,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  primaryBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  secondaryBtn: {
    backgroundColor: '#0F766E',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  warningBtn: {
    backgroundColor: '#D97706',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  dangerBtn: {
    backgroundColor: '#DC2626',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  disabledBtn: {
    opacity: 0.45,
  },
  pressedBtn: {
    opacity: 0.82,
  },
  btnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  idText: {
    fontSize: 12,
    fontFamily: 'monospace',
    color: '#475569',
  },
});
