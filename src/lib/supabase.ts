import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { ExpoSecureStoreAdapter } from "@/lib/secureStorage";


const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn("Supabase URL / Anon Key belum diisi di file .env!");
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: ExpoSecureStoreAdapter, 
    persistSession: true,            
    autoRefreshToken: true,          
    detectSessionInUrl: false,       
  },
});

if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}