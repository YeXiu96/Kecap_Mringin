import { supabase } from "@/lib/supabase";
import { Profile, Product, SalesInventory, Store } from "@/types/domain";

const productListeners = new Set<(products: readonly Product[]) => void>();
const inventoryListeners = new Set<(items: readonly SalesInventory[]) => void>();
const storeListeners = new Set<(stores: readonly Store[]) => void>();

let productsCache: readonly Product[] = [];
let inventoryCache: readonly SalesInventory[] = [];
let storesCache: readonly Store[] = [];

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

export function getCachedProducts(): Product[] {
  return productsCache.map((p) => ({ ...p }));
}

export function getCachedSalesInventory(): SalesInventory[] {
  return inventoryCache.map((i) => ({ ...i }));
}

export function getCachedStores(): Store[] {
  return storesCache.map((s) => ({ ...s }));
}

export async function fetchProducts(): Promise<Product[]> {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (error) throw new Error(error.message);
  productsCache = (data ?? []).map((row) => ({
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
    updatedAt: row.updated_at,
  }));
  const snapshot = getCachedProducts();
  productListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

export async function upsertProduct(input: {
  id?: string;
  name: string;
  variant: string;
  sizeMl: number;
  warehouseStock: number;
  factoryPrice: number;
  salesMargin: number;
  storePrice: number;
  retailPrice: number;
}): Promise<void> {
  const payload = {
    name: input.name.trim(),
    variant: input.variant.trim(),
    size_ml: input.sizeMl,
    warehouse_stock: input.warehouseStock,
    factory_price: input.factoryPrice,
    sales_margin: input.salesMargin,
    store_price: input.storePrice,
    retail_price: input.retailPrice,
    updated_at: new Date().toISOString(),
  };

  const query = input.id
    ? supabase.from("products").update(payload).eq("id", input.id)
    : supabase.from("products").insert(payload);

  const { error } = await query;
  if (error) throw new Error(error.message);
  await fetchProducts();
}

export async function fetchSalesInventory(salesId?: string): Promise<SalesInventory[]> {
  let query = supabase.from("sales_inventory").select("*");
  if (salesId) query = query.eq("sales_id", salesId);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  inventoryCache = (data ?? []).map((row) => ({
    salesId: row.sales_id,
    productId: row.product_id,
    goodQty: row.good_qty,
    damagedQty: row.damaged_qty,
    updatedAt: row.updated_at,
  }));
  const snapshot = getCachedSalesInventory();
  inventoryListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

export async function fetchActiveSalesAccounts(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active, created_at")
    .eq("role", "sales")
    .order("full_name", { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    fullName: row.full_name,
    role: "sales",
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  }));
}

export async function setAccountActiveStatus(userId: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.rpc("owner_set_account_status", {
    p_user_id: userId,
    p_is_active: isActive,
  });
  if (error) throw new Error(error.message);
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
  await Promise.all([fetchProducts(), fetchSalesInventory()]);
}

export async function fetchStores(): Promise<Store[]> {
  const { data, error } = await supabase
    .from("stores")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw new Error(error.message);
  storesCache = (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    address: row.address,
    phone: row.phone,
    createdBy: row.created_by,
    createdAt: row.created_at,
  }));
  const snapshot = getCachedStores();
  storeListeners.forEach((fn) => fn(snapshot));
  return snapshot;
}

export async function createStore(input: {
  name: string;
  address: string;
  phone: string;
  createdBy: string;
}): Promise<Store> {
  const { data, error } = await supabase
    .from("stores")
    .insert({
      name: input.name.trim(),
      address: input.address.trim(),
      phone: input.phone.trim(),
      created_by: input.createdBy,
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  await fetchStores();
  return {
    id: data.id,
    name: data.name,
    address: data.address,
    phone: data.phone,
    createdBy: data.created_by,
    createdAt: data.created_at,
  };
}
