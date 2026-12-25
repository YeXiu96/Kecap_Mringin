import { createClient, type Session } from "@supabase/supabase-js";
import { AppState } from "react-native";
import { ExpoSecureStoreAdapter } from "@/lib/secureStorage";


const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn("Supabase URL / Anon Key belum diisi di file .env!");
}

// Sama dengan kunci bawaan supabase-js, jadi pengguna yang sudah login tidak perlu login ulang.
const projectRef = supabaseUrl.replace(/^https?:\/\//, "").split(/[.:/]/)[0];
const SESSION_KEY = `sb-${projectRef}-auth-token`;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storageKey: SESSION_KEY,
    storage: ExpoSecureStoreAdapter, 
    persistSession: true,            
    autoRefreshToken: true,          
    detectSessionInUrl: false,       
  },
});

if (process.env.EXPO_OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}

/** Sesi yang tersimpan di HP, dibaca tanpa memperbarui token ke server. */
export async function readStoredSession(): Promise<Session | null> {
  try {
    const session = JSON.parse((await ExpoSecureStoreAdapter.getItem(SESSION_KEY)) ?? "null") as Session | null;
    return session?.user ? session : null;
  } catch {
    return null;
  }
}
