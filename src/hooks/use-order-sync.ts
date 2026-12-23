import { addNetworkStateListener } from "expo-network";
import { useEffect } from "react";
import { AppState } from "react-native";
import { syncOrders } from "@/services/orderHistoryService";

/** Memicu sinkronisasi saat login, saat aplikasi kembali dibuka, dan saat jaringan berubah. */
export function useOrderSync(userId?: string | null): void {
  useEffect(() => {
    if (!userId) return;
    const sync = () => void syncOrders(userId);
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
