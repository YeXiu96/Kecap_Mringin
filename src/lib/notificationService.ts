import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { isRunningInExpoGo } from "expo";
import { Platform } from "react-native";

export const CHANNELS = {
  default: "default", 
  pesanan: "pesanan", 
  pengingat: "pengingat", 
  promo: "promo",
} as const;

export async function ensureAndroidChannelsAsync(): Promise<void> {
  if (Platform.OS !== "android") return;

  await Notifications.setNotificationChannelAsync(CHANNELS.default, {
    name: "Notifikasi Umum",
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#78350f",
    sound: "default",
  });
  await Notifications.setNotificationChannelAsync(CHANNELS.pesanan, {
    name: "Pesanan & Stok",
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400],
    lightColor: "#ea580c",
    sound: "default",
  });
  await Notifications.setNotificationChannelAsync(CHANNELS.pengingat, {
    name: "Pengingat Sales",
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250],
    sound: "default",
  });
  await Notifications.setNotificationChannelAsync(CHANNELS.promo, {
    name: "Promo Kecap Mringin",
    importance: AndroidImportance.DEFAULT,
  });
}

export function setupForegroundNotificationHandler(): void {
  if (Platform.OS === "web") return;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, 
      shouldShowList: true, 
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureNotificationPermissionAsync(): Promise<boolean> {
  if (Platform.OS === "web") return false;

  // Cek izin yang sudah ada
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  if (existingStatus === "granted") return true;

  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted";
}

export async function registerForPushNotificationsAsync(): Promise<string> {
  if (Platform.OS === "web") {
    throw new Error("Token push hanya tersedia di aplikasi Android/iOS, bukan di browser.");
  }

  if (!Device.isDevice) {
    throw new Error("Gunakan HP fisik. Emulator/simulator tidak bisa menerima token push.");
  }

  if (Platform.OS === "android" && isRunningInExpoGo()) {
    throw new Error(
      "Expo Go di Android tidak mendukung push jarak jauh sejak SDK 53. " +
        "Gunakan development build, atau uji dengan iPhone. Notifikasi lokal tetap bisa dipakai.",
    );
  }

  await ensureAndroidChannelsAsync();

  const granted = await ensureNotificationPermissionAsync();
  if (!granted) {
    throw new Error("Izin notifikasi ditolak. Aktifkan lewat Pengaturan HP > Aplikasi > Notifikasi.");
  }

  const projectId =
    Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
  if (!projectId) {
    throw new Error("projectId belum ada di app.json. Jalankan `npx eas init` di folder proyek.");
  }

  const pushTokenData = await Notifications.getExpoPushTokenAsync({ projectId });
  return pushTokenData.data;
}