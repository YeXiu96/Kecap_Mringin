import { getNetworkStateAsync } from "expo-network";

const READ_TIMEOUT_MS = 12_000;

/** true hanya jika perangkat pasti tidak terhubung; status yang tidak diketahui dianggap online. */
export async function isDeviceOffline(): Promise<boolean> {
  try {
    return (await getNetworkStateAsync()).isConnected === false;
  } catch {
    return false;
  }
}

/**
 * Membaca data server dengan batas waktu, supaya layar cepat beralih ke cache lokal.
 * Tanpa ini, supabase-js bisa menunggu sekitar 30 detik saat token habis dan perangkat offline.
 */
export async function readRemote<T>(load: () => Promise<T>): Promise<T> {
  if (await isDeviceOffline()) throw new Error("Perangkat sedang offline.");
  return withTimeout(load(), READ_TIMEOUT_MS);
}

export async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Request timeout: server tidak merespons.")), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
