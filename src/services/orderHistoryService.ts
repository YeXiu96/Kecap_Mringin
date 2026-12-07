import { ExpoSecureStoreAdapter } from "@/lib/secureStorage";
import { supabase } from "@/lib/supabase";
import { OrderReceipt } from "@/types/order";

const LOCAL_ORDERS_PREFIX = "mringin_orders_";

function getStorageKey(userId?: string | null): string {
  const safeId = userId ? userId.replace(/[^a-zA-Z0-9_-]/g, "_") : "guest";
  return `${LOCAL_ORDERS_PREFIX}${safeId}`;
}

/**
 * Menyimpan pesanan baru ke penyimpanan lokal dan mencoba sync ke Supabase.
 */
export async function saveOrder(receipt: OrderReceipt, userId?: string | null): Promise<void> {
  const storageKey = getStorageKey(userId);
  const enrichedReceipt: OrderReceipt = {
    ...receipt,
    userId: userId || undefined,
    createdAt: receipt.createdAt || new Date().toISOString(),
  };

  // 1. Simpan ke local storage (selalu berhasil & instan)
  try {
    const raw = await ExpoSecureStoreAdapter.getItem(storageKey);
    const existing: OrderReceipt[] = raw ? JSON.parse(raw) : [];
    // Masukkan pesanan terbaru di paling atas
    const updated = [enrichedReceipt, ...existing.filter((o) => o.orderId !== enrichedReceipt.orderId)];
    await ExpoSecureStoreAdapter.setItem(storageKey, JSON.stringify(updated));
  } catch (err) {
    console.warn("Gagal menyimpan pesanan ke storage lokal:", err);
  }

  // 2. Jika user terautentikasi dan ada koneksi Supabase, coba simpan ke cloud
  if (userId) {
    try {
      const { error } = await supabase.from("orders").insert([
        {
          order_id: enrichedReceipt.orderId,
          user_id: userId,
          product_name: enrichedReceipt.productName,
          quantity: enrichedReceipt.quantity,
          subtotal: enrichedReceipt.subtotal,
          discount_amount: enrichedReceipt.discountAmount,
          final_price: enrichedReceipt.finalPrice,
          status: enrichedReceipt.status,
          created_at: enrichedReceipt.createdAt,
        },
      ]);
      if (error) {
        // Jangan crash jika tabel belum dibuat di Supabase oleh praktikan
        console.log("Supabase orders table info:", error.message);
      }
    } catch (err) {
      console.log("Supabase insert skipped:", err);
    }
  }
}

/**
 * Mengambil daftar seluruh riwayat pesanan milik user yang sedang aktif.
 */
export async function getOrderHistory(userId?: string | null): Promise<OrderReceipt[]> {
  const storageKey = getStorageKey(userId);
  let localOrders: OrderReceipt[] = [];

  // 1. Ambil data lokal
  try {
    const raw = await ExpoSecureStoreAdapter.getItem(storageKey);
    if (raw) {
      localOrders = JSON.parse(raw);
    }
  } catch (err) {
    console.warn("Gagal membaca order history lokal:", err);
  }

  // 2. Jika ada userId, coba kueri cloud Supabase
  if (userId) {
    try {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

      if (!error && data && data.length > 0) {
        // Konversi kolom database ke OrderReceipt
        const cloudOrders: OrderReceipt[] = data.map((row: any) => ({
          orderId: row.order_id || row.id,
          userId: row.user_id,
          productName: row.product_name,
          quantity: row.quantity,
          remainingStock: 0,
          subtotal: row.subtotal,
          discountAmount: row.discount_amount || 0,
          finalPrice: row.final_price,
          status: row.status || "CONFIRMED",
          timestamp: new Date(row.created_at).toLocaleTimeString("id-ID"),
          createdAt: row.created_at,
        }));

        // Gabungkan dan hilangkan duplikasi berdasarkan orderId
        const map = new Map<string, OrderReceipt>();
        cloudOrders.forEach((o) => map.set(o.orderId, o));
        localOrders.forEach((o) => {
          if (!map.has(o.orderId)) map.set(o.orderId, o);
        });

        return Array.from(map.values()).sort(
          (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        );
      }
    } catch (err) {
      console.log("Supabase fetch fallback to local:", err);
    }
  }

  return localOrders;
}

/**
 * Memperbarui status atau catatan pesanan (UPDATE - Codelab 5).
 */
export async function updateOrderStatus(
  orderId: string,
  newStatus: "CONFIRMED" | "COMPLETED" | "CANCELLED",
  userId?: string | null,
  notes?: string
): Promise<void> {
  const storageKey = getStorageKey(userId);

  // 1. Update lokal
  try {
    const raw = await ExpoSecureStoreAdapter.getItem(storageKey);
    if (raw) {
      const existing: OrderReceipt[] = JSON.parse(raw);
      const updated = existing.map((o) =>
        o.orderId === orderId ? { ...o, status: newStatus, notes: notes !== undefined ? notes : o.notes } : o
      );
      await ExpoSecureStoreAdapter.setItem(storageKey, JSON.stringify(updated));
    }
  } catch (err) {
    console.warn("Gagal update pesanan lokal:", err);
  }

  // 2. Update Supabase jika ada koneksi
  if (userId) {
    try {
      await supabase
        .from("orders")
        .update({ status: newStatus })
        .eq("order_id", orderId)
        .eq("user_id", userId);
    } catch (err) {
      console.log("Supabase update skipped:", err);
    }
  }
}

/**
 * Menghapus / membatalkan pesanan (DELETE - Codelab 5).
 */
export async function deleteOrder(
  orderId: string,
  userId?: string | null
): Promise<OrderReceipt | null> {
  const storageKey = getStorageKey(userId);
  let deletedItem: OrderReceipt | null = null;

  // 1. Hapus dari lokal
  try {
    const raw = await ExpoSecureStoreAdapter.getItem(storageKey);
    if (raw) {
      const existing: OrderReceipt[] = JSON.parse(raw);
      deletedItem = existing.find((o) => o.orderId === orderId) || null;
      const filtered = existing.filter((o) => o.orderId !== orderId);
      await ExpoSecureStoreAdapter.setItem(storageKey, JSON.stringify(filtered));
    }
  } catch (err) {
    console.warn("Gagal menghapus pesanan lokal:", err);
  }

  // 2. Hapus dari Supabase jika ada koneksi
  if (userId) {
    try {
      await supabase
        .from("orders")
        .delete()
        .eq("order_id", orderId)
        .eq("user_id", userId);
    } catch (err) {
      console.log("Supabase delete skipped:", err);
    }
  }

  return deletedItem;
}

/**
 * Menghapus riwayat pesanan lokal (opsional untuk testing).
 */
export async function clearLocalOrderHistory(userId?: string | null): Promise<void> {
  const storageKey = getStorageKey(userId);
  await ExpoSecureStoreAdapter.removeItem(storageKey);
}
