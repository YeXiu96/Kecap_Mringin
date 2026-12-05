import * as Haptics from "expo-haptics";
import { Alert, Platform } from "react-native";

let hapticsEnabled = true;

/**
 * Mengaktifkan atau menonaktifkan umpan balik getaran (Haptics) secara global.
 */
export function setGlobalHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
}

/**
 * Mengembalikan status aktif tidaknya umpan balik getaran saat ini.
 */
export function isGlobalHapticsEnabled(): boolean {
  return hapticsEnabled;
}

/**
 * Memicu getaran impact (Ringan, Sedang, Berat) secara aman pada perangkat native.
 */
export async function triggerImpact(
  style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Medium,
  enabledOverride?: boolean,
): Promise<boolean> {
  const active = enabledOverride ?? hapticsEnabled;
  if (!active || Platform.OS === "web") return false;
  try {
    await Haptics.impactAsync(style);
    return true;
  } catch {
    return false;
  }
}

/**
 * Memicu getaran notifikasi (Success, Warning, Error) secara aman pada perangkat native.
 */
export async function triggerNotification(
  type: Haptics.NotificationFeedbackType = Haptics.NotificationFeedbackType.Success,
  enabledOverride?: boolean,
): Promise<boolean> {
  const active = enabledOverride ?? hapticsEnabled;
  if (!active || Platform.OS === "web") return false;
  try {
    await Haptics.notificationAsync(type);
    return true;
  } catch {
    return false;
  }
}

/**
 * Memicu getaran pilihan halus (selection) saat tombol stepper/tab ditekan.
 */
export async function triggerSelection(enabledOverride?: boolean): Promise<boolean> {
  const active = enabledOverride ?? hapticsEnabled;
  if (!active || Platform.OS === "web") return false;
  try {
    await Haptics.selectionAsync();
    return true;
  } catch {
    return false;
  }
}

/**
 * Menampilkan Alert yang kompatibel untuk Android, iOS, dan Web.
 */
export function showAppAlert(title: string, message: string, onOk?: () => void): void {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
    }
    if (onOk) onOk();
  } else {
    Alert.alert(title, message, [{ text: "OK", onPress: onOk }]);
  }
}
