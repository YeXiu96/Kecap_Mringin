import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Alert, Platform } from 'react-native';

// Configure foreground notification behavior so banners and sounds appear when the app is active.
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export interface PushTokenResult {
  token: string | null;
  error?: string;
}

function notifyUser(title: string, message: string): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(`${title}\n\n${message}`);
    }
    return;
  }
  Alert.alert(title, message);
}

async function configureAndroidChannel(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'General Tactical Notifications',
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#fafafa',
      sound: 'default',
    });
  }
}

/**
 * Ensures local/remote notifications have OS permission before scheduling.
 */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') {
    notifyUser(
      'Khusus Perangkat Mobile',
      'Penjadwalan expo-notifications tidak tersedia di Web. Jalankan aplikasi di iOS atau Android (Expo Go).'
    );
    return false;
  }

  await configureAndroidChannel();

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    notifyUser(
      'Permission Denied',
      "You won't receive notifications without granting permission!"
    );
    return false;
  }

  return true;
}

/**
 * STEP 1 & 2: Validate physical device hardware and configure Android Notification Channel.
 */
export async function setupDeviceAndChannel(): Promise<{
  ready: boolean;
  error?: string;
}> {
  if (Platform.OS === 'web') {
    const message =
      'ExponentPushToken hanya dapat diambil di perangkat fisik iOS/Android (Expo Go), bukan di Web.';
    notifyUser('Khusus Perangkat Mobile', message);
    return { ready: false, error: message };
  }

  if (!Device.isDevice) {
    const message =
      'Harus menggunakan perangkat fisik (HP asli) untuk Remote Push Token. Simulator/Emulator tidak menghasilkan token push yang valid.';
    notifyUser('Physical Device Required', message);
    return { ready: false, error: message };
  }

  await configureAndroidChannel();
  return { ready: true };
}

/**
 * STEP 3 & 4: Request permissions and fetch the unique ExponentPushToken.
 */
export async function registerForPushNotificationsAsync(
  manualProjectId?: string
): Promise<PushTokenResult> {
  try {
    const deviceCheck = await setupDeviceAndChannel();
    if (!deviceCheck.ready) {
      return { token: null, error: deviceCheck.error };
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      const message =
        'Izin notifikasi ditolak. Aktifkan izin notifikasi di Pengaturan perangkat Anda.';
      notifyUser('Permission Denied', message);
      return { token: null, error: message };
    }

    const projectId =
      manualProjectId?.trim() ||
      Constants?.expoConfig?.extra?.eas?.projectId ||
      Constants?.easConfig?.projectId;

    const pushTokenData = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );

    const token = pushTokenData.data;
    console.log('Your Device Push Token:', token);
    return { token };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Terjadi kesalahan saat mengambil ExponentPushToken.';
    console.warn('Failed to obtain push token:', message);
    notifyUser('Gagal Mendapatkan Token', message);
    return { token: null, error: message };
  }
}

/**
 * Triggers an instant local notification (trigger: null).
 */
export async function triggerInstantNotification(): Promise<string | null> {
  const granted = await ensureNotificationPermission();
  if (!granted) return null;

  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'Instant Tactical Alert ⚡',
      body: 'Notifikasi lokal instan berhasil dipicu di perangkat Anda!',
      sound: true,
      data: { screen: '/local', source: 'instant' },
    },
    trigger: null,
  });
}

/**
 * Schedules a one-shot local notification after 5 seconds.
 */
export async function scheduleFiveSecondNotification(): Promise<string | null> {
  const granted = await ensureNotificationPermission();
  if (!granted) return null;

  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'Timer 5 Detik Selesai! ⏱️',
      body: 'Notifikasi terjadwal 5 detik berhasil dijalankan.',
      sound: true,
      data: { screen: '/local', source: 'five-second' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 5,
    },
  });
}

/**
 * CODELAB 1: Repeating Daily Alarm using SchedulableTriggerInputTypes.DAILY.
 */
export async function scheduleDailyLunchReminder(
  hour = 12,
  minute = 0
): Promise<string | null> {
  const granted = await ensureNotificationPermission();
  if (!granted) return null;

  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'Lunchtime Operative! 🍛',
      body: 'Your favorite Level 5 Seblak spot is open. Order now before it sells out!',
      sound: true,
      data: { promoCode: 'EATG00D99', screen: '/local' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
    },
  });
}

/**
 * Schedules a 30-minute study session reminder and returns its notification ID.
 */
export async function scheduleStudySessionReminder(
  seconds = 30 * 60
): Promise<string | null> {
  const granted = await ensureNotificationPermission();
  if (!granted) return null;

  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'Sesi Belajar Dimulai! 📚',
      body: 'Pengingat: Sesi Belajar dalam 30 menit.',
      sound: true,
      data: { screen: '/local', mission: 'study-session' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds,
    },
  });
}

/**
 * CODELAB 2: Cancels only the specific scheduled notification by its stored ID.
 */
export async function completeMissionAndCancelAlert(
  notificationId: string
): Promise<void> {
  if (Platform.OS === 'web') {
    notifyUser(
      'Khusus Perangkat Mobile',
      'Pembatalan notifikasi terjadwal tidak tersedia di Web.'
    );
    return;
  }

  if (!notificationId) {
    notifyUser('Tidak Ada Pengingat', 'Belum ada notificationId yang tersimpan.');
    return;
  }

  await Notifications.cancelScheduledNotificationAsync(notificationId);
  notifyUser(
    'Mission Accomplished!',
    `Pengingat dengan ID ${notificationId} telah dibatalkan.`
  );
}

/**
 * Cancels a specific scheduled notification by its ID.
 */
export async function cancelSpecificReminder(
  notificationId: string
): Promise<void> {
  if (Platform.OS === 'web') return;

  await Notifications.cancelScheduledNotificationAsync(notificationId);
  notifyUser('Mission Aborted', 'Scheduled reminder has been canceled!');
}

/**
 * Wipes all scheduled notifications and dismisses active alerts in the tray.
 */
export async function clearAllReminders(): Promise<void> {
  if (Platform.OS === 'web') {
    notifyUser(
      'Khusus Perangkat Mobile',
      'Manajemen antrean notifikasi tidak tersedia di Web.'
    );
    return;
  }

  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.dismissAllNotificationsAsync();
  notifyUser('Tray Cleared', 'All reminders have been wiped clean.');
}
