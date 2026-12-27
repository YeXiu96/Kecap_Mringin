import { createClient } from "@supabase/supabase-js";
import * as Crypto from "expo-crypto";
import { assertSameAccount, getActiveUserId, onAccountSwitch } from "@/lib/activeUser";
import { readCache, writeCache } from "@/lib/localStore";
import { readRemote } from "@/lib/network";
import { supabase } from "@/lib/supabase";
import { applyToInventory, applyToProducts, notIncluded, Snapshot } from "@/services/pendingOperations";
import { loadSnapshot, readActiveQueue, submitOperation, subscribeQueue } from "@/services/syncService";
import { Profile, Product, SalesInventory, StockMovement, Store } from "@/types/domain";

const productListeners = new Set<(products: readonly Product[]) => void>();
const inventoryListeners = new Set<(items: readonly SalesInventory[]) => void>();
const storeListeners = new Set<(stores: readonly Store[]) => void>();
const movementListeners = new Set<(items: readonly StockMovement[]) => void>();

/** Data server terakhir. Yang ditampilkan ke layar (*Cache) adalah data ini ditambah isi antrean. */
let productsBase: Snapshot<readonly Product[]> | null = null;
let inventoryBase: Snapshot<readonly SalesInventory[]> | null = null;
/** Sales yang stoknya sedang ditampilkan; "all" untuk owner. */
let inventoryScope = "all";
let productsCache: readonly Product[] = [];
let inventoryCache: readonly SalesInventory[] = [];
let storesCache: readonly Store[] = [];
let movementsCache: readonly StockMovement[] = [];
/** Riwayat yang sedang ditampilkan: milik siapa dan berapa baris yang diminta. */
let movementsScope: { salesId?: string; limit: number } | null = null;
let salesAccountsCache: readonly Profile[] = [];

const CACHE_TTL_MS = 30_000;
const fetchedAt: Record<string, number> = {};
const isFresh = (key: string, force?: boolean) =>
  !force && fetchedAt[key] !== undefined && Date.now() - fetchedAt[key] < CACHE_TTL_MS;

onAccountSwitch(() => {
  productsBase = null;
  inventoryBase = null;
  inventoryScope = "all";
  productsCache = [];
  inventoryCache = [];
  storesCache = [];
  movementsCache = [];
  movementsScope = null;
  salesAccountsCache = [];
  for (const key of Object.keys(fetchedAt)) delete fetchedAt[key];
});

export function subscribeProducts(listener: (products: readonly Product[]) => void): () => void {
  productListeners.add(listener);
  return () => {
    productListeners.delete(listener);
  };
}

export function subscribeSalesInventory(listener: (items: readonly SalesInventory[]) => void): () => void {
  inventoryListeners.add(listener);
  return () => {
    inventoryListeners.delete(listener);
  };
}

export function subscribeStores(listener: (stores: readonly Store[]) => void): () => void {
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

export function subscribeStockMovements(listener: (items: readonly StockMovement[]) => void): () => void {
  movementListeners.add(listener);
  return () => {
    movementListeners.delete(listener);
  };
}

export function getCachedProducts(): Product[] {
  return productsCache.map((p) => ({ ...p }));
}

export function getCachedSalesInventory(): SalesInventory[] {
  return inventoryCache.map((i) => ({ ...i }));
}

export function getCachedStores(): Store[] {
  return storesCache.map((s) => ({ ...s }));
}

export function getCachedStockMovements(): StockMovement[] {
  return movementsCache.map((m) => ({ ...m }));
}

export function getCachedSalesAccounts(): Profile[] {
  return salesAccountsCache.map((a) => ({ ...a }));
}

async function publishProducts(): Promise<Product[]> {
  const base = productsBase;
  if (base) {
    const queue = await readActiveQueue();
    // Selama antrean dibaca, data dasar bisa diganti request lain atau dikosongkan karena ganti akun.
    if (productsBase !== base) return publishProducts();
    productsCache = applyToProducts(base.data, notIncluded(queue, base));
  }
  const snapshot = getCachedProducts();
  productListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

async function publishInventory(): Promise<SalesInventory[]> {
  const base = inventoryBase;
  if (base) {
    const queue = await readActiveQueue();
    if (inventoryBase !== base) return publishInventory();
    inventoryCache = applyToInventory(base.data, notIncluded(queue, base));
  }
  const snapshot = getCachedSalesInventory();
  inventoryListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

subscribeQueue(async (event) => {
  if (productsBase) await publishProducts();
  if (inventoryBase) await publishInventory();
  if (event === "server") void refreshStock().catch(() => {});
});

/** Mengambil ulang stok dan riwayat yang sedang tampil, setelah transaksi mengubahnya di server. */
export async function refreshStock(): Promise<void> {
  const refreshes: Promise<unknown>[] = [];
  if (inventoryBase) {
    const salesId = inventoryScope === "all" ? undefined : inventoryScope;
    refreshes.push(fetchProducts({ force: true }), fetchSalesInventory(salesId, { force: true }));
  }
  if (movementsScope) refreshes.push(fetchStockMovements({ ...movementsScope, force: true }));
  await Promise.all(refreshes);
}

export async function fetchProducts(options?: { force?: boolean }): Promise<Product[]> {
  const userId = getActiveUserId();
  const owner = userId ?? "shared";
  if (!productsBase) {
    const warm = await readCache<Snapshot<Product[]>>(owner, "products").catch(() => null);
    if (warm) {
      productsBase = warm;
      await publishProducts();
    }
  }
  if (productsBase && isFresh("products", options?.force)) {
    return publishProducts();
  }
  try {
    const loaded = await loadSnapshot(() =>
      readRemote(async () => {
        const { data, error } = await supabase
          .from("products")
          .select("*")
          .eq("is_active", true)
          .order("name", { ascending: true });

        if (error) throw new Error(error.message);
        return (data ?? []).map((row) => ({
          id: row.id,
          name: row.name,
          variant: row.variant,
          sizeMl: row.size_ml,
          warehouseStock: row.warehouse_stock,
          factoryPrice: row.factory_price,
          salesMargin: row.sales_margin,
          storePrice: row.store_price,
          retailPrice: row.retail_price,
          isActive: row.is_active,
          createdAt: row.created_at ?? row.updated_at,
          updatedAt: row.updated_at,
        }));
      })
    );
    assertSameAccount(userId);
    productsBase = loaded;
    fetchedAt.products = Date.now();
    void writeCache(owner, "products", loaded).catch(() => {});
  } catch (err) {
    assertSameAccount(userId);
    const cached = await readCache<Snapshot<Product[]>>(owner, "products").catch(() => null);
    if (!cached) throw err;
    productsBase = cached;
  }
  return publishProducts();
}

export async function upsertProduct(input: {
  id?: string;
  name: string;
  variant: string;
  sizeMl: number;
  /** Selisih stok gudang yang diubah owner; untuk produk baru, stok awalnya. */
  stockChange: number;
  factoryPrice: number;
  salesMargin: number;
  retailPrice: number;
}): Promise<void> {
  const payload = {
    name: input.name.trim(),
    variant: input.variant.trim(),
    size_ml: input.sizeMl,
    factory_price: input.factoryPrice,
    sales_margin: input.salesMargin,
    // Harga ke toko selalu setoran owner + bagian sales, supaya uang yang diterima habis terbagi.
    store_price: input.factoryPrice + input.salesMargin,
    retail_price: input.retailPrice,
    updated_at: new Date().toISOString(),
  };

  const query = input.id
    ? supabase.from("products").update(payload).eq("id", input.id)
    : supabase.from("products").insert({ ...payload, warehouse_stock: input.stockChange });

  const { error } = await query;
  if (error) throw new Error(error.message);
  if (input.id && input.stockChange !== 0) await adjustWarehouseStock(input.id, input.stockChange);
  await fetchProducts({ force: true });
}

/** Mengirim selisihnya saja, supaya barang yang baru diambil sales tidak tertimpa angka lama di layar owner. */
async function adjustWarehouseStock(productId: string, delta: number): Promise<void> {
  const { error } = await supabase.rpc("adjust_warehouse_stock", { p_product_id: productId, p_delta: delta });
  if (error) throw new Error(error.message);
}

export async function addWarehouseStock(productId: string, addQty: number): Promise<void> {
  if (addQty <= 0) throw new Error("Jumlah penambahan stok harus lebih dari 0.");
  await adjustWarehouseStock(productId, addQty);
  await fetchProducts({ force: true });
}

export async function fetchSalesInventory(
  salesId?: string,
  options?: { force?: boolean }
): Promise<SalesInventory[]> {
  const userId = getActiveUserId();
  const cacheOwner = salesId ?? "all";
  const cacheKey = `inventory:${cacheOwner}`;
  if (!inventoryBase || inventoryScope !== cacheOwner) {
    const warm = await readCache<Snapshot<SalesInventory[]>>(cacheOwner, "sales_inventory").catch(() => null);
    if (warm) {
      inventoryScope = cacheOwner;
      inventoryBase = warm;
      await publishInventory();
    }
  }
  if (inventoryBase && inventoryScope === cacheOwner && isFresh(cacheKey, options?.force)) {
    return publishInventory();
  }
  let base: Snapshot<readonly SalesInventory[]>;
  try {
    base = await loadSnapshot(() =>
      readRemote(async () => {
        let query = supabase.from("sales_inventory").select("*");
        if (salesId) query = query.eq("sales_id", salesId);

        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return (data ?? []).map((row) => ({
          salesId: row.sales_id,
          productId: row.product_id,
          goodQty: row.good_qty,
          damagedQty: row.damaged_qty,
          updatedAt: row.updated_at,
        }));
      })
    );
    assertSameAccount(userId);
    fetchedAt[cacheKey] = Date.now();
    void writeCache(cacheOwner, "sales_inventory", base).catch(() => {});
  } catch (err) {
    assertSameAccount(userId);
    const cached = await readCache<Snapshot<SalesInventory[]>>(cacheOwner, "sales_inventory").catch(() => null);
    if (!cached) throw err;
    base = cached;
  }
  inventoryScope = cacheOwner;
  inventoryBase = base;
  return publishInventory();
}

export async function fetchActiveSalesAccounts(options?: { force?: boolean }): Promise<Profile[]> {
  const userId = getActiveUserId();
  if (salesAccountsCache.length === 0) {
    const warm = await readCache<Profile[]>("owner", "sales_accounts").catch(() => null);
    if (warm && warm.length > 0) salesAccountsCache = warm;
  }
  if (salesAccountsCache.length > 0 && isFresh("sales_accounts", options?.force)) {
    return getCachedSalesAccounts();
  }
  try {
    const list = await readRemote(async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, role, is_active, created_at")
        .eq("role", "sales")
        .order("full_name", { ascending: true });

      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => ({
        id: row.id,
        fullName: row.full_name,
        role: "sales" as const,
        isActive: Boolean(row.is_active),
        createdAt: row.created_at,
      }));
    });
    assertSameAccount(userId);
    salesAccountsCache = list;
    fetchedAt.sales_accounts = Date.now();
    void writeCache("owner", "sales_accounts", list).catch(() => {});
    return getCachedSalesAccounts();
  } catch (err) {
    assertSameAccount(userId);
    if (salesAccountsCache.length > 0) return getCachedSalesAccounts();
    const cached = await readCache<Profile[]>("owner", "sales_accounts").catch(() => null);
    if (!cached) throw err;
    salesAccountsCache = cached;
    return getCachedSalesAccounts();
  }
}

export async function createSalesAccountByOwner(input: {
  fullName: string;
  email: string;
  password: string;
  activateImmediately: boolean;
}): Promise<void> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL || "";
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!url || !anonKey) throw new Error("Konfigurasi Supabase belum lengkap.");

  // Client terisolasi tanpa persistSession agar sesi Owner yang sedang login tidak tertimpa
  const isolatedClient = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const { data, error } = await isolatedClient.auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      data: {
        full_name: input.fullName.trim(),
        role: "sales",
      },
    },
  });
  if (error) throw new Error(error.message);

  if (input.activateImmediately && data.user?.id) {
    await setAccountActiveStatus(data.user.id, true);
  }
}

export async function setAccountActiveStatus(userId: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.rpc("owner_set_account_status", {
    p_user_id: userId,
    p_is_active: isActive,
  });
  if (error) throw new Error(error.message);
  salesAccountsCache = salesAccountsCache.map((a) =>
    a.id === userId ? { ...a, isActive } : a
  );
  void writeCache("owner", "sales_accounts", salesAccountsCache).catch(() => {});
}

export async function updateSalesAccountName(userId: string, fullName: string): Promise<void> {
  const cleanName = fullName.trim();
  if (!cleanName) throw new Error("Nama sales wajib diisi.");
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: cleanName })
    .eq("id", userId);
  if (error) throw new Error(error.message);
  await fetchActiveSalesAccounts({ force: true });
}

export async function removeSalesAccount(userId: string): Promise<"deleted" | "deactivated"> {
  const { data, error } = await supabase.rpc("owner_delete_sales_account", { p_user_id: userId });
  if (error) throw new Error(error.message);
  await fetchActiveSalesAccounts({ force: true });
  return data as "deleted" | "deactivated";
}

export async function transferWarehouseToSales(
  salesId: string,
  productId: string,
  qty: number
): Promise<void> {
  const { error } = await supabase.rpc("warehouse_to_sales", {
    p_sales_id: salesId,
    p_product_id: productId,
    p_qty: qty,
  });
  if (error) throw new Error(error.message);
  await Promise.all([
    fetchProducts({ force: true }),
    fetchSalesInventory(undefined, { force: true }),
    fetchStockMovements({ force: true }),
  ]);
}

export async function salesPickupStock(input: {
  productId: string;
  qty: number;
  salesId: string;
}): Promise<{ id: string; queued: boolean }> {
  const movementId = Crypto.randomUUID();
  const { queued } = await submitOperation({
    userId: input.salesId,
    opKind: "SALES_PICKUP",
    entityId: movementId,
    payload: { p_movement_id: movementId, p_product_id: input.productId, p_qty: input.qty },
  });
  if (!queued) void fetchStockMovements({ salesId: input.salesId, force: true }).catch(() => {});
  return { id: movementId, queued };
}

export async function salesReturnToWarehouse(input: {
  productId: string;
  qty: number;
  salesId: string;
}): Promise<{ id: string; queued: boolean }> {
  const movementId = Crypto.randomUUID();
  const { queued } = await submitOperation({
    userId: input.salesId,
    opKind: "SALES_RETURN_WAREHOUSE",
    entityId: movementId,
    payload: { p_movement_id: movementId, p_product_id: input.productId, p_qty: input.qty },
  });
  if (!queued) void fetchStockMovements({ salesId: input.salesId, force: true }).catch(() => {});
  return { id: movementId, queued };
}

export async function cancelStockMovementSameDay(
  movementId: string,
  reason = "Salah input",
  salesId?: string
): Promise<void> {
  const { error } = await supabase.rpc("cancel_stock_movement_same_day", {
    p_movement_id: movementId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  await Promise.all([
    fetchProducts({ force: true }),
    fetchSalesInventory(salesId, { force: true }),
    fetchStockMovements({ salesId, force: true }),
  ]);
}

export async function fetchStockMovements(filter?: {
  salesId?: string;
  limit?: number;
  force?: boolean;
}): Promise<StockMovement[]> {
  const userId = getActiveUserId();
  const cacheOwner = filter?.salesId ?? "all";
  const cacheKey = `movements:${cacheOwner}`;
  const limit = filter?.limit ?? 200;
  const isLoaded = movementsScope?.salesId === filter?.salesId && limit <= (movementsScope?.limit ?? 0);
  if (movementsCache.length === 0) {
    const warm = await readCache<StockMovement[]>(cacheOwner, "stock_movements").catch(() => null);
    if (warm && warm.length > 0) {
      movementsCache = warm;
      const warmSnap = getCachedStockMovements();
      movementListeners.forEach((fn) => fn(warmSnap));
    }
  }
  if (isLoaded && isFresh(cacheKey, filter?.force)) {
    return getCachedStockMovements();
  }
  try {
    const loaded = await readRemote(async () => {
      let query = supabase
        .from("stock_movements")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);

      if (filter?.salesId) query = query.eq("sales_id", filter.salesId);

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => ({
        id: row.id,
        productId: row.product_id,
        salesId: row.sales_id ?? undefined,
        storeId: row.store_id ?? undefined,
        noteId: row.note_id ?? undefined,
        movementType: row.movement_type,
        qty: row.qty,
        cancelledAt: row.cancelled_at ?? undefined,
        cancelledBy: row.cancelled_by ?? undefined,
        cancelReason: row.cancel_reason ?? undefined,
        createdBy: row.created_by,
        createdAt: row.created_at,
      }));
    });
    assertSameAccount(userId);
    movementsCache = loaded;
    movementsScope = { salesId: filter?.salesId, limit };
    fetchedAt[cacheKey] = Date.now();
    void writeCache(cacheOwner, "stock_movements", loaded).catch(() => {});
  } catch (err) {
    assertSameAccount(userId);
    const cached = await readCache<StockMovement[]>(cacheOwner, "stock_movements").catch(() => null);
    if (!cached) throw err;
    movementsCache = cached;
  }

  const snapshot = getCachedStockMovements();
  movementListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

export async function fetchStores(options?: { force?: boolean }): Promise<Store[]> {
  const userId = getActiveUserId();
  if (storesCache.length === 0) {
    const warm = await readCache<Store[]>("shared", "stores").catch(() => null);
    if (warm && warm.length > 0) {
      storesCache = warm;
      const warmSnap = getCachedStores();
      storeListeners.forEach((fn) => fn(warmSnap));
    }
  }
  if (storesCache.length > 0 && isFresh("stores", options?.force)) {
    return getCachedStores();
  }
  try {
    const loaded = await readRemote(async () => {
      const { data, error } = await supabase
        .from("stores")
        .select("*")
        .order("name", { ascending: true });

      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        address: row.address,
        phone: row.phone,
        mapsUrl: row.maps_url ?? undefined,
        photoPath: row.photo_path ?? undefined,
        createdBy: row.created_by,
        createdAt: row.created_at,
      }));
    });
    assertSameAccount(userId);
    storesCache = loaded;
    fetchedAt.stores = Date.now();
    void writeCache("shared", "stores", loaded).catch(() => {});
  } catch (err) {
    assertSameAccount(userId);
    const cached = await readCache<Store[]>("shared", "stores").catch(() => null);
    if (!cached) throw err;
    storesCache = cached;
  }
  const snapshot = getCachedStores();
  storeListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

export async function createStore(input: {
  name: string;
  address: string;
  phone: string;
  mapsUrl?: string;
  createdBy: string;
}): Promise<Store> {
  const { data, error } = await supabase
    .from("stores")
    .insert({
      name: input.name.trim(),
      address: input.address.trim(),
      phone: input.phone.trim(),
      maps_url: input.mapsUrl?.trim() || null,
      created_by: input.createdBy,
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  await fetchStores({ force: true });
  return {
    id: data.id,
    name: data.name,
    address: data.address,
    phone: data.phone,
    mapsUrl: data.maps_url ?? undefined,
    photoPath: data.photo_path ?? undefined,
    createdBy: data.created_by,
    createdAt: data.created_at,
  };
}

export async function updateStore(input: {
  id: string;
  name: string;
  address: string;
  phone: string;
  mapsUrl?: string;
}): Promise<void> {
  const { data, error } = await supabase
    .from("stores")
    .update({
      name: input.name.trim(),
      address: input.address.trim(),
      phone: input.phone.trim(),
      maps_url: input.mapsUrl?.trim() || null,
    })
    .eq("id", input.id)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    throw new Error("Perubahan toko ditolak oleh izin database (RLS). Pastikan policy stores_update_active_users sudah dijalankan.");
  }
  await fetchStores({ force: true });
}

export async function updateStorePhoto(id: string, photoPath: string): Promise<void> {
  const { data, error } = await supabase
    .from("stores")
    .update({ photo_path: photoPath })
    .eq("id", id)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    throw new Error("Foto toko ditolak oleh izin database (RLS). Pastikan policy stores_update_active_users sudah dijalankan.");
  }
  await fetchStores({ force: true });
}

export async function deleteStore(id: string): Promise<void> {
  const { data, error } = await supabase.from("stores").delete().eq("id", id).select("id");
  if (error) {
    if (error.code === "23503") {
      throw new Error("Toko yang sudah memiliki nota tidak dapat dihapus.");
    }
    throw new Error(error.message);
  }
  if (!data || data.length === 0) {
    throw new Error("Hapus toko ditolak oleh izin database (RLS). Pastikan policy stores_delete_active_users sudah dijalankan.");
  }
  await fetchStores({ force: true });
}
