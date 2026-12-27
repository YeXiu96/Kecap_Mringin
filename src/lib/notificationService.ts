import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { supabase } from "@/lib/supabase";

/**
 * Konfigurasi global foreground notification handler (Modul 6 - Push Notification).
 * Menggunakan properti modern Expo SDK 58 (shouldShowBanner & shouldShowList).
 */
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export interface NotificationPayload {
  screen?: string;
  noteId?: string;
  settlementId?: string;
  [key: string]: unknown;
}

export interface PushRegistrationResult {
  token: string | null;
  status: "granted" | "denied" | "simulator" | "web" | "error";
  message: string;
}

/**
 * Menyiapkan Android Notification Channel (wajib untuk Android 8.0+ / API 26+).
 */
export async function setupAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== "android") return;

  await Notifications.setNotificationChannelAsync("default", {
    name: "Notifikasi Nota Sales Mringin",
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#3D4FB5",
    sound: "default",
  });
}

/**
 * Meminta izin notifikasi dan mengambil ExponentPushToken (melalui Expo Push Service / FCM v1).
 */
export async function registerForPushNotificationsAsync(): Promise<PushRegistrationResult> {
  if (Platform.OS === "web") {
    return {
      token: null,
      status: "web",
      message: "Push notification native hanya tersedia di perangkat Android / iOS.",
    };
  }

  await setupAndroidNotificationChannel();

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== "granted") {
    return {
      token: null,
      status: "denied",
      message: "Izin notifikasi ditolak oleh pengguna.",
    };
  }

  if (!Device.isDevice) {
    return {
      token: null,
      status: "simulator",
      message: "Gunakan perangkat fisik Android/iOS untuk mendapatkan ExponentPushToken.",
    };
  }

  try {
    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    const pushTokenData = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );

    return {
      token: pushTokenData.data,
      status: "granted",
      message: "Berhasil mendapatkan ExponentPushToken (siap diuji via Expo Push / Firebase FCM).",
    };
  } catch (err: any) {
    return {
      token: null,
      status: "error",
      message:
        err?.message ||
        "Gagal mengambil token push. Pastikan EAS projectId & Firebase FCM sudah terkonfigurasi saat build.",
    };
  }
}

/**
 * Memicu notifikasi lokal secara instan (trigger: null).
 */
export async function scheduleInstantNotification(
  title: string,
  body: string,
  data: NotificationPayload = {}
): Promise<string> {
  await setupAndroidNotificationChannel();
  return Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
      data,
    },
    trigger: null,
  });
}

/**
 * Menjadwalkan notifikasi lokal tertunda (berdasarkan detik) dan mengembalikan notificationId.
 */
export async function scheduleDelayedNotification(
  title: string,
  body: string,
  seconds: number,
  data: NotificationPayload = {}
): Promise<string> {
  await setupAndroidNotificationChannel();
  return Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
      data,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: Math.max(1, Math.round(seconds)),
    },
  });
}

/**
 * Menjadwalkan pengingat harian (mis. pengingat setor penjualan sore hari).
 */
export async function scheduleDailySettlementReminder(
  hour = 17,
  minute = 0
): Promise<string> {
  await setupAndroidNotificationChannel();
  return Notifications.scheduleNotificationAsync({
    content: {
      title: "Pengingat Setoran Harian",
      body: "Jangan lupa cek nota merah dan lakukan setoran hari ini di Nota Sales Mringin.",
      sound: true,
      data: { screen: "/settlements" },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
    },
  });
}

/**
 * Membatalkan satu notifikasi terjadwal berdasarkan notificationId.
 */
export async function cancelScheduledNotification(notificationId: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(notificationId);
}

/**
 * Membatalkan semua notifikasi terjadwal dan membersihkan tray notifikasi.
 */
export async function clearAllNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.dismissAllNotificationsAsync();
}

/**
 * Mengekstrak target route dari payload notifikasi untuk in-app routing / deep linking.
 */
export function resolveNotificationTargetRoute(
  response: Notifications.NotificationResponse | null | undefined
): string | null {
  if (!response) return null;
  const data = response.notification.request.content.data as NotificationPayload | undefined;
  if (typeof data?.screen === "string" && data.screen.startsWith("/")) {
    return data.screen;
  }
  if (typeof data?.noteId === "string" && data.noteId.length > 0) {
    return `/notes/${data.noteId}`;
  }
  if (typeof data?.settlementId === "string" && data.settlementId.length > 0) {
    return `/settlements/${data.settlementId}`;
  }
  return null;
}

export const LOW_WAREHOUSE_STOCK_THRESHOLD = 15;
export const LOW_SALES_STOCK_THRESHOLD = 5;

let lastLowStockSignature = "";

export interface LowStockCheckItem {
  name: string;
  qty: number;
}

/**
 * Mengirim notifikasi stok rendah otomatis untuk Owner (stok gudang <= 15)
 * maupun Sales (stok bawaan <= 5), dengan deduplikasi agar tidak spam.
 */
export async function notifyLowStockIfNeeded(params: {
  role: "owner" | "sales";
  items: LowStockCheckItem[];
}): Promise<void> {
  if (Platform.OS === "web") return;

  const threshold =
    params.role === "owner" ? LOW_WAREHOUSE_STOCK_THRESHOLD : LOW_SALES_STOCK_THRESHOLD;
  const lowItems = params.items.filter((item) => item.qty <= threshold);

  if (lowItems.length === 0) {
    lastLowStockSignature = "";
    return;
  }

  const signature = `${params.role}:${lowItems.map((i) => `${i.name}=${i.qty}`).sort().join("|")}`;
  if (signature === lastLowStockSignature) return;
  lastLowStockSignature = signature;

  const preview = lowItems
    .slice(0, 2)
    .map((i) => `${i.name} (sisa ${i.qty} btl)`)
    .join(", ");
  const extra = lowItems.length > 2 ? ` +${lowItems.length - 2} lainnya` : "";

  const isOwner = params.role === "owner";
  await scheduleInstantNotification(
    isOwner ? "Peringatan Stok Gudang Rendah" : "Stok Bawaan Menipis",
    isOwner
      ? `${preview}${extra}. Ketuk untuk menambah stok gudang.`
      : `${preview}${extra}. Ketuk untuk pickup barang dari gudang.`,
    { screen: isOwner ? "/owner/products" : "/sales/pickup" }
  ).catch(() => {});
}

/**
 * Menyimpan ExponentPushToken milik user yang sedang login ke Supabase (public.profiles)
 * agar bisa menerima Remote Push Notification lintas perangkat (Owner <-> Sales).
 */
export async function saveMyPushToken(token: string): Promise<void> {
  if (!token) return;
  try {
    await supabase.rpc("save_my_push_token", { p_token: token });
  } catch (err: any) {
    console.warn("Gagal menyimpan push token:", err?.message);
  }
}

/**
 * Mengirim Remote Push Notification melalui Expo Push API (Modul 6 bagian 3.5).
 */
async function sendRemotePushToTokens(
  tokens: string[],
  title: string,
  body: string,
  data: NotificationPayload = {}
): Promise<void> {
  const validTokens = [...new Set(tokens.map((t) => t.trim()).filter((t) => t.startsWith("ExponentPushToken[")))];
  if (validTokens.length === 0) return;

  const messages = validTokens.map((to) => ({
    to,
    title,
    body,
    sound: "default",
    data,
  }));

  try {
    await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(messages),
    });
  } catch (err: any) {
    console.warn("Gagal mengirim remote push:", err?.message);
  }
}

/**
 * Mengirim Remote Push ke semua Owner aktif (mis. saat Sales pickup/retur stok,
 * membuat nota, mengirim setoran, atau saat stok gudang menipis).
 */
export async function notifyOwnersRemote(
  title: string,
  body: string,
  screen: string
): Promise<void> {
  try {
    const { data, error } = await supabase.rpc("get_push_tokens_by_role", { p_role: "owner" });
    if (error || !Array.isArray(data)) return;
    const tokens = data
      .map((row: { expo_push_token?: string | null }) => row?.expo_push_token ?? "")
      .filter(Boolean);
    await sendRemotePushToTokens(tokens, title, body, { screen });
  } catch {
    // Abaikan diam-diam saat offline
  }
}

/**
 * Mengirim Remote Push ke 1 user tertentu (mis. Owner menyerahkan stok ke Sales
 * atau memverifikasi setoran milik Sales tersebut).
 */
export async function notifyUserRemote(
  userId: string,
  title: string,
  body: string,
  screen: string
): Promise<void> {
  if (!userId) return;
  try {
    const { data, error } = await supabase.rpc("get_user_push_token", { p_user_id: userId });
    if (error || typeof data !== "string" || !data) return;
    await sendRemotePushToTokens([data], title, body, { screen });
  } catch {
    // Abaikan diam-diam saat offline
  }
}

/**
 * Memastikan pengingat setoran harian (17:00) terjadwal otomatis sekali tanpa duplikat.
 */
export async function ensureDailySettlementReminder(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const alreadyExists = scheduled.some(
      (item) => (item.content.data as NotificationPayload | undefined)?.screen === "/settlements"
    );
    if (!alreadyExists) {
      await scheduleDailySettlementReminder(17, 0);
    }
  } catch {
    // Abaikan jika izin notifikasi belum diberikan
  }
}
