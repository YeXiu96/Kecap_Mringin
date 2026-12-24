import { addNetworkStateListener } from "expo-network";
import { useEffect } from "react";
import { AppState } from "react-native";
import { syncAll } from "@/services/syncService";

/** Memicu sinkronisasi antrean foto & outbox saat login, aplikasi aktif, dan jaringan pulih. */
export function useAppSync(userId?: string | null): void {
  useEffect(() => {
    if (!userId) return;
    const sync = () => void syncAll(userId);
    sync();

    const network = addNetworkStateListener(({ isConnected }) => {
      if (isConnected) sync();
    });
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });

    return () => {
      network.remove();
      appState.remove();
    };
  }, [userId]);
}
