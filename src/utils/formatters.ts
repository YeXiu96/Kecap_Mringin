/**
 * Utility functions untuk format data di aplikasi Kecap Mringin
 * Melengkapi struktur standar Modul 3: app/, components/, services/, types/, utils/
 */

export function formatRupiah(amount: number): string {
  return `Rp ${Number(amount || 0).toLocaleString("id-ID")}`;
}

// ID pesanan berupa UUID; layar cukup menampilkan kode pendek. ID lama "KM-..." tetap apa adanya.
export function formatOrderCode(orderId: string): string {
  return orderId.startsWith("KM-") ? orderId : `KM-${orderId.slice(0, 8).toUpperCase()}`;
}

export function formatEuro(amount: number): string {
  return `€${Number(amount || 0).toFixed(2)}`;
}

