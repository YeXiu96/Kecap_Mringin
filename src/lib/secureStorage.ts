import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const isWeb = Platform.OS === "web";

// Saat web di-render di server (output "static"), window belum ada
const hasLocalStorage = () => typeof window !== "undefined" && !!window.localStorage;

export const ExpoSecureStoreAdapter = {
  // Membaca token dari brankas
  getItem: async (key: string): Promise<string | null> => {
    if (isWeb) {
      return hasLocalStorage() ? window.localStorage.getItem(key) : null;
    }
    return SecureStore.getItemAsync(key);
  },

  // Menyimpan / memperbarui token
  setItem: async (key: string, value: string): Promise<void> => {
    if (isWeb) {
      if (hasLocalStorage()) window.localStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },

  // Menghapus token (dipanggil Supabase saat sign out)
  removeItem: async (key: string): Promise<void> => {
    if (isWeb) {
      if (hasLocalStorage()) window.localStorage.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
};

// TUGAS 1: Standalone Secure Token Helper (Materi 1.2)
const TOKEN_KEY = "mringin_auth_token";

export async function saveAuthToken(token: string): Promise<void> {
  if (isWeb) {
    if (hasLocalStorage()) window.localStorage.setItem(TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getAuthToken(): Promise<string | null> {
  if (isWeb) {
    return hasLocalStorage() ? window.localStorage.getItem(TOKEN_KEY) : null;
  }
  return await SecureStore.getItemAsync(TOKEN_KEY);
}

export async function deleteAuthToken(): Promise<void> {
  if (isWeb) {
    if (hasLocalStorage()) window.localStorage.removeItem(TOKEN_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
