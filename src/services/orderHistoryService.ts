import { ExpoSecureStoreAdapter } from "@/lib/secureStorage";
import { supabase } from "@/lib/supabase";
import { OrderReceipt } from "@/types/order";

const LOCAL_ORDERS_PREFIX = "mringin_orders_";

function getStorageKey(userId?: string | null): string {
  const safeId = userId ? userId.replace(/[^a-zA-Z0-9_-]/g, "_") : "guest";
  return `${LOCAL_ORDERS_PREFIX}${safeId}`;
}

export async function saveOrder(receipt: OrderReceipt, userId?: string | null): Promise<void> {
  const storageKey = getStorageKey(userId);
  const createdAt = receipt.createdAt || new Date().toISOString();
  let finalOrderId = receipt.orderId;

  // 1. Jika user login, simpan dulu ke Supabase agar ID lokal & cloud 100% sama (tidak duplikat)
  if (userId) {
    try {
      const { data, error } = await supabase
        .from("orders")
        .insert([
          {
            user_id: userId,
            product_name: receipt.productName,
            quantity: receipt.quantity,
            unit_price: receipt.quantity > 0 ? receipt.subtotal / receipt.quantity : 0,
            subtotal: receipt.subtotal,
            discount_amount: receipt.discountAmount,
            final_price: receipt.finalPrice,
            status: receipt.status,
            created_at: createdAt,
          },
        ])
        .select("id, created_at")
        .single();

      if (!error && data?.id) {
        finalOrderId = data.id;
      } else if (error) {
        console.log("Supabase orders table info:", error.message);
      }
    } catch (err) {
      console.log("Supabase insert skipped:", err);
    }
  }

  // 2. Simpan ke local cache dengan ID yang sudah disinkronkan
  const enrichedReceipt: OrderReceipt = {
    ...receipt,
    orderId: finalOrderId,
    userId: userId || undefined,
    createdAt,
  };

  try {
    const raw = await ExpoSecureStoreAdapter.getItem(storageKey);
    const existing: OrderReceipt[] = raw ? JSON.parse(raw) : [];
    const updated = [enrichedReceipt, ...existing.filter((o) => o.orderId !== enrichedReceipt.orderId)];
    await ExpoSecureStoreAdapter.setItem(storageKey, JSON.stringify(updated));
  } catch (err) {
    console.warn("Gagal menyimpan pesanan ke storage lokal:", err);
  }
}

export async function getOrderHistory(userId?: string | null): Promise<OrderReceipt[]> {
  const storageKey = getStorageKey(userId);

  // 1. Jika user login, gunakan Supabase sebagai sumber utama agar tidak pernah duplikat dengan cache lokal
  if (userId) {
    try {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

      if (!error && data) {
        const cloudOrders: OrderReceipt[] = data.map((row: any) => ({
          orderId: row.id,
          userId: row.user_id,
          productName: row.product_name,
          quantity: row.quantity,
          remainingStock: 0,
          subtotal: Number(row.subtotal),
          discountAmount: Number(row.discount_amount || 0),
          finalPrice: Number(row.final_price),
          status: row.status || "CONFIRMED",
          timestamp: new Date(row.created_at).toLocaleTimeString("id-ID"),
          createdAt: row.created_at,
        }));

        // Sinkronkan cache lokal agar bersih dari ID lokal lama yang duplikat
        try {
          await ExpoSecureStoreAdapter.setItem(storageKey, JSON.stringify(cloudOrders));
        } catch {
          // Abaikan jika gagal menulis cache
        }

        return cloudOrders;
      }
    } catch (err) {
      console.log("Supabase fetch fallback to local:", err);
    }
  }

  // 2. Fallback ke data lokal jika offline atau guest
  try {
    const raw = await ExpoSecureStoreAdapter.getItem(storageKey);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch (err) {
    console.warn("Gagal membaca order history lokal:", err);
  }

  return [];
}

export async function updateOrderStatus(
  orderId: string,
  newStatus: "CONFIRMED" | "COMPLETED" | "CANCELLED",
  userId?: string | null,
  notes?: string,
): Promise<void> {
  const storageKey = getStorageKey(userId);

  try {
    const raw = await ExpoSecureStoreAdapter.getItem(storageKey);
    if (raw) {
      const existing: OrderReceipt[] = JSON.parse(raw);
      const updated = existing.map((o) =>
        o.orderId === orderId ? { ...o, status: newStatus, notes: notes !== undefined ? notes : o.notes } : o,
      );
      await ExpoSecureStoreAdapter.setItem(storageKey, JSON.stringify(updated));
    }
  } catch (err) {
    console.warn("Gagal update pesanan lokal:", err);
  }

  if (userId) {
    try {
      await supabase.from("orders").update({ status: newStatus }).eq("id", orderId).eq("user_id", userId);
    } catch (err) {
      console.log("Supabase update skipped:", err);
    }
  }
}

export async function deleteOrder(orderId: string, userId?: string | null): Promise<OrderReceipt | null> {
  const storageKey = getStorageKey(userId);
  let deletedItem: OrderReceipt | null = null;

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

  if (userId) {
    try {
      await supabase.from("orders").delete().eq("id", orderId).eq("user_id", userId);
    } catch (err) {
      console.log("Supabase delete skipped:", err);
    }
  }

  return deletedItem;
}
