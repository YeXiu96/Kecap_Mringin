import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { isRunningInExpoGo } from "expo";
import { Platform } from "react-native";
import { productData } from "@/constants/productData";

export const CHANNELS = {
  default: "default",
  pesanan: "pesanan",
  pengingat: "pengingat",
  promo: "promo",
} as const;

export async function ensureAndroidChannelsAsync(): Promise<void> {
  if (Platform.OS !== "android") return;

  try {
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
  } catch (err) {
    // Di Expo Go Android (SDK 53+), setNotificationChannelAsync bisa gagal; jangan hentikan notifikasi lokal.
    console.warn("[Notification] Gagal membuat channel Android:", err);
  }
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

export interface ExpoPushPayload {
  to: string;
  title: string;
  body: string;
  sound?: "default" | null;
  channelId?: string;
  data?: Record<string, unknown>;
}

export interface ExpoPushTicketResponse {
  data?: {
    status: "ok" | "error";
    id?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
  errors?: { code?: string; message?: string }[];
}

export async function sendExpoPushNotificationAsync(
  payload: ExpoPushPayload,
): Promise<ExpoPushTicketResponse> {
  const token = payload.to.trim();
  if (!token.startsWith("ExponentPushToken[") && !token.startsWith("ExpoPushToken[")) {
    throw new Error("Format token tidak valid. Harus diawali ExponentPushToken[...] atau ExpoPushToken[...].");
  }

  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Accept-encoding": "gzip, deflate",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      to: token,
      title: payload.title,
      body: payload.body,
      sound: payload.sound ?? "default",
      channelId: payload.channelId ?? CHANNELS.default,
      data: payload.data ?? {},
    }),
  });

  const json = (await response.json()) as ExpoPushTicketResponse;
  if (!response.ok) {
    const errMsg = json.errors?.[0]?.message || `HTTP ${response.status} dari Expo Push Server.`;
    throw new Error(errMsg);
  }
  if (json.data?.status === "error") {
    throw new Error(json.data.message || "Expo Push Server menolak pengiriman notifikasi.");
  }

  return json;
}

export interface ExpoPushReceiptResult {
  status: "ok" | "error" | "pending";
  message?: string;
  details?: Record<string, unknown>;
}

export async function checkExpoPushReceiptAsync(
  ticketId: string,
): Promise<ExpoPushReceiptResult> {
  const response = await fetch("https://exp.host/--/api/v2/push/getReceipts", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ids: [ticketId] }),
  });

  const json = (await response.json()) as {
    data?: Record<string, { status: "ok" | "error"; message?: string; details?: Record<string, unknown> }>;
    errors?: { message?: string }[];
  };

  if (!response.ok) {
    throw new Error(json.errors?.[0]?.message || `HTTP ${response.status} saat cek receipt.`);
  }

  const receipt = json.data?.[ticketId];
  if (!receipt) {
    return { status: "pending", message: "Masih diproses Expo/APNs. Coba cek lagi beberapa detik." };
  }
  return receipt;
}

const ALLOWED_SCREENS = new Set([
  "/",
  "/details",
  "/orders",
  "/market",
  "/camera",
  "/location",
  "/document",
  "/device",
  "/local",
  "/push",
  "/push-test",
]);

export interface ResolvedNotificationRoute {
  pathname: string;
  params?: Record<string, string>;
}

export function resolveNotificationRoute(
  data: Record<string, unknown> | undefined | null,
): ResolvedNotificationRoute {
  const rawScreen = typeof data?.screen === "string" ? data.screen.trim() : "";
  const pathname = ALLOWED_SCREENS.has(rawScreen) ? rawScreen : "/";

  if (pathname === "/details") {
    const productId =
      typeof data?.productId === "string"
        ? data.productId
        : typeof data?.id === "string"
          ? data.id
          : "1";
    const found = productData.find((p) => p.id === productId) ?? productData[0];
    return {
      pathname: "/details",
      params: {
        id: found.id,
        name: found.name,
        price: String(found.price),
        variant: found.variant,
        inStock: String(found.inStock),
        stock: String(found.stock),
        sizeMl: String(found.sizeMl),
      },
    };
  }

  return { pathname };
}