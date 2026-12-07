# Kecap Mringin — Aplikasi Mobile Katalog & Pemesanan

Aplikasi mobile e-commerce berbasis **React Native + Expo SDK 58** untuk katalog, pemesanan, manajemen riwayat transaksi, dan pemantauan harga pasar **Kecap Mringin**. Aplikasi ini menggunakan **Expo Router** untuk navigasi berbasis file, **Supabase** untuk autentikasi dan database cloud, **Expo SecureStore** untuk penyimpanan token sesi terenkripsi, serta integrasi **Apify API** untuk data pasar eksternal.

README ini disusun lengkap sebagai dokumentasi teknis project sekaligus laporan **5 Problem Engineering** (lokasi kode, cuplikan kode, alasan teknis, dan solusi perbaikan) mengacu pada buku ***Building Mobile Apps at Scale: 39 Engineering Challenges*** oleh Gergely Orosz.

---

## Daftar Isi

1. [Tech Stack](#1-tech-stack)
2. [Alur Kerja Aplikasi & Root Navigation](#2-alur-kerja-aplikasi--root-navigation)
3. [Struktur Direktori & Peta Lokasi Kode](#3-struktur-direktori--peta-lokasi-kode)
4. [Detail 5 Problem Engineering (Lokasi Kode, Alasan, & Solusi)](#4-detail-5-problem-engineering-lokasi-kode-alasan--solusi)
   - [Problem #1: State Management In-Memory & Stale State Badge Antar Layar](#problem-1-state-management-in-memory--stale-state-badge-antar-layar)
   - [Problem #2: Offline Support Rapuh (Silent Failure) & Penyalahgunaan SecureStore](#problem-2-offline-support-rapuh-silent-failure--penyalahgunaan-securestore)
   - [Problem #3: UI Performance — Nested Vertical FlatList di Dalam ScrollView](#problem-3-ui-performance--nested-vertical-flatlist-di-dalam-scrollview)
   - [Problem #4: Security — Secret Token Terekspos di Client & Validasi Harga/Promo Client-Side](#problem-4-security--secret-token-terekspos-di-client--validasi-hargapromo-client-side)
   - [Problem #5: Ketiadaan Error Boundary, Automated Testing, & Optimasi App Size](#problem-5-ketiadaan-error-boundary-automated-testing--optimasi-app-size)
5. [Cara Menjalankan Project Secara Lokal](#5-cara-menjalankan-project-secara-lokal)

---

## 1. Tech Stack

| Komponen | Teknologi / Versi (`package.json`) |
| :--- | :--- |
| **Framework & Runtime** | Expo SDK `~58.0.26`, React `19.3.0`, React Native `0.88.1` |
| **Navigasi** | Expo Router `~58.0.32` (*File-based Routing* & `experiments.typedRoutes: true`) |
| **Bahasa & Linter** | TypeScript `~6.0.3`, ESLint (`eslint-config-expo ~58.0.4`) |
| **Backend & Autentikasi** | Supabase (`@supabase/supabase-js ^2.119.2`) |
| **Secure Storage** | `expo-secure-store ~58.0.3` (Keychain iOS / Keystore Android, fallback `localStorage` di Web) |
| **API Eksternal** | Apify Dataset API (`https://api.apify.com/v2`) |

---

## 2. Alur Kerja Aplikasi & Root Navigation

Titik masuk utama (*root entry*) aplikasi dikonfigurasi pada `package.json` (`"main": "expo-router/entry"`) yang langsung memuat [`src/app/_layout.tsx`](./src/app/_layout.tsx).

```mermaid
flowchart TD
    A["App Startup — src/app/_layout.tsx (RootLayout)"] --> B["AuthProvider — src/context/AuthContext.tsx"]
    B --> C["Rehidrasi Sesi via ExpoSecureStoreAdapter (src/lib/secureStorage.ts)"]
    C --> D{"Apakah session Supabase aktif?"}
    D -- "Tidak ada session" --> E["Route Guard redirect ke /(auth)/login"]
    D -- "Session aktif" --> F["Masuk ke Katalog Utama — / (src/app/index.tsx)"]
    E -- "signInWithPassword / signUp berhasil" --> F
    F -- "Pilih produk (productCard.tsx)" --> G["Detail & Checkout — /details (src/app/details.tsx)"]
    F -- "Ikon keranjang / Tab Pesanan" --> H["Riwayat Pesanan CRUD — /orders (src/app/orders.tsx)"]
    F -- "Tab Pasar API" --> I["Pasar Global Apify — /market (src/app/market.tsx)"]
    G -- "processOrderTransaction + saveOrder" --> H
```

### Penjelasan Alur Per Layar:
1. **Root Layout & Route Guards (`src/app/_layout.tsx`):**
   - `RootLayout` (baris 95–101) membungkus seluruh app dalam `<AuthProvider>`.
   - `RootLayoutNav` (baris 11–93) mengecek `session` dan `isLoading` dari `useAuth()`. Selama `isLoading === true`, tampil indikator loading agar tidak terjadi *flicker* layar.
   - `useEffect` (baris 18–30) menjalankan *Route Protection Guards*: user yang belum login dipaksa ke `/(auth)/login`, sedangkan user yang sudah login otomatis diarahkan ke `/`.
   - Seluruh `Stack.Screen` memakai `headerShown: false` sehingga setiap layar mengelola header mobile masing-masing.
2. **Autentikasi (`src/app/(auth)/login.tsx`, `src/lib/supabase.ts`, `src/lib/secureStorage.ts`):**
   - Client Supabase diinisialisasi di `src/lib/supabase.ts` dengan `storage: ExpoSecureStoreAdapter`, `persistSession: true`, dan `autoRefreshToken: true`, serta listener `AppState` untuk menghentikan/memulai refresh token saat aplikasi berpindah background/foreground.
   - Layar login mendukung tab **Masuk** (`signInWithPassword`) dan **Daftar Akun** (`signUp`).
3. **Beranda Katalog (`src/app/index.tsx`, `src/components/ProductCatalog.tsx`, `src/components/productCard.tsx`):**
   - Menyediakan frame aplikasi mobile (`maxWidth: 480`), Top App Bar (logo, badge keranjang, avatar profil), search bar, promo banner heritage, grid produk 2-kolom dengan filter kategori + sortir harga, modal profil, dan *Bottom Navigation Bar*.
4. **Detail Produk & Checkout (`src/app/details.tsx`, `src/services/orderService.ts`):**
   - Mengatur kuantitas pesanan, memvalidasi kode promo (`validatePromoCode`), mengurangi stok (`validateAndDeductStock`), membuat struk `OrderReceipt`, lalu menyimpannya melalui `saveOrder()`.
5. **Riwayat Pesanan CRUD (`src/app/orders.tsx`, `src/services/orderHistoryService.ts`):**
   - **Read:** `getOrderHistory(userId)` membaca data lokal dan menyinkronkan dengan tabel `orders` Supabase.
   - **Update:** `updateOrderStatus()` mengubah status `CONFIRMED` menjadi `COMPLETED`.
   - **Delete:** `deleteOrder()` menghapus pesanan sekaligus memulihkan stok lewat `restoreProductStock()`.
6. **Pasar Global Eksternal (`src/app/market.tsx`, `src/services/marketService.ts`):**
   - Mengambil dataset produk kecap dari Apify API melalui `fetchMarketProducts()`.

---

## 3. Struktur Direktori & Peta Lokasi Kode

```text
Kecap_Mringin-modul4/
├── app.json                                  # Konfigurasi Expo, plugin, icon, & typedRoutes
├── package.json                              # Dependensi & script Expo (start, lint, android, ios, web)
├── supabase_orders.sql                       # DDL tabel `orders` & kebijakan Row Level Security (RLS)
├── assets/
│   └── images/
│       ├── logo-mringin.jpg                  # Logo utama brand Kecap Mringin
│       └── products/                         # Gambar produk kecap & ilustrasi rumah heritage
└── src/
    ├── app/                                  # Layar navigasi berbasis file (Expo Router)
    │   ├── _layout.tsx                       # Root navigator, AuthProvider, & Route Protection Guards
    │   ├── index.tsx                         # Halaman beranda katalog mobile-first & bottom nav bar
    │   ├── details.tsx                       # Halaman detail produk, cek promo, & checkout
    │   ├── orders.tsx                        # Halaman riwayat pesanan (filter, selesai, batalkan)
    │   ├── market.tsx                        # Halaman data pasar global dari Apify API
    │   ├── explore.tsx                       # File template bawaan Expo (tidak terhubung ke navigasi)
    │   └── (auth)/
    │       └── login.tsx                     # Halaman Login & Daftar Akun Supabase Auth
    ├── components/                           # Komponen UI reusable
    │   ├── ProductCatalog.tsx                # Pencarian, filter kategori, sortir harga, & grid FlatList
    │   ├── productCard.tsx                   # Kartu produk individual (varian, wishlist, harga, tombol pesan)
    │   └── ModernSidebar.tsx                 # Komponen sidebar lama (tersisa dari iterasi desain sebelumnya)
    ├── constants/                            # Konstanta tema, gambar, & data statis
    │   ├── appTheme.ts                       # Token warna, border radius, dan shadow
    │   ├── productData.ts                    # Data produk statis in-memory (4 varian kecap)
    │   └── productImages.ts                  # Helper pemetaan gambar lokal berdasarkan varian/nama produk
    ├── context/
    │   └── AuthContext.tsx                   # Context global sesi auth (user, session, isLoading, signOut)
    ├── lib/
    │   ├── supabase.ts                       # Setup client Supabase + AppState listener auto-refresh token
    │   └── secureStorage.ts                  # Adapter ExpoSecureStoreAdapter (SecureStore vs localStorage)
    ├── services/                             # Layer logika bisnis & komunikasi API/database
    │   ├── orderService.ts                   # Validasi promo, mutasi stok, & proses checkout transaksi
    │   ├── orderHistoryService.ts            # CRUD riwayat pesanan (lokal SecureStore + cloud Supabase)
    │   └── marketService.ts                  # Pengambilan data produk dari Apify REST API
    └── types/                                # Kontrak tipe TypeScript
        ├── product.ts                        # Interface Product & VariantType
        ├── order.ts                          # Interface OrderRequest, OrderReceipt, PromoDiscount, OrderStatus
        └── marketProduct.ts                  # Interface ApifyProductItem & MarketProduct
```

### Peta Cepat Pencarian Kode (Navigasi Review)

| Topik yang Ingin Dicek | File Sumber | Simbol / Baris Kunci |
| :--- | :--- | :--- |
| **Root & Proteksi Rute** | `src/app/_layout.tsx` | `RootLayout` (L95–101), `RootLayoutNav` (L11–93), `useEffect` guard (L18–30) |
| **Session & Rehidrasi Auth** | `src/context/AuthContext.tsx` | `AuthProvider` (L15–54), `getSession` & `onAuthStateChange` (L23–36) |
| **Storage Token Terenkripsi** | `src/lib/secureStorage.ts` | `ExpoSecureStoreAdapter` (L9–35) |
| **Client Supabase** | `src/lib/supabase.ts` | `createClient` (L13–20), `AppState.addEventListener` (L22–30) |
| **Form Masuk & Daftar** | `src/app/(auth)/login.tsx` | `handleAuth` (`signUp` & `signInWithPassword`) |
| **Beranda & Bottom Nav** | `src/app/index.tsx` | `IndexScreen`, badge `orderCount` (L28–32), `ScrollView` + `ProductCatalog` (L115–150) |
| **Katalog, Filter, & Grid** | `src/components/ProductCatalog.tsx` | Filter/sort (L57–88), `<FlatList numColumns={2}>` (L127–150) |
| **Kartu Produk & Parameter Harga** | `src/components/productCard.tsx` | `handlePress` mengirim `price` via `router.push` (L16–29) |
| **Checkout & Mutasi Stok** | `src/services/orderService.ts` | `validatePromoCode` (L16–48), `validateAndDeductStock` (L51–88), `restoreProductStock` (L90–98) |
| **CRUD Order Lokal & Supabase** | `src/services/orderHistoryService.ts` | `saveOrder` (L15–58), `getOrderHistory` (L63–119), `updateOrderStatus` (L124–158), `deleteOrder` (L163–197) |
| **API Eksternal Apify** | `src/services/marketService.ts` | `TOKEN` (L5), `fetchMarketProducts` (L21–60) |
| **Skema Database & RLS** | `supabase_orders.sql` | `CREATE TABLE public.orders` (L8–19), kebijakan RLS `SELECT`/`INSERT` (L24–36) |

---

## 4. Detail 5 Problem Engineering (Lokasi Kode, Alasan, & Solusi)

Audit berikut mengevaluasi implementasi project saat ini menggunakan standar arsitektur aplikasi mobile produksi dari buku ***Building Mobile Apps at Scale: 39 Engineering Challenges*** (Gergely Orosz).

---

### Problem #1: State Management In-Memory & Stale State Badge Antar Layar

- **Referensi Buku:** Bab 1 (*State Management*, hal. 12–14) & Bab 14 (*Application State & Event-Driven Changes*, hal. 51–52)
- **Lokasi Kode:**
  - `src/constants/productData.ts` (baris 3–44)
  - `src/services/orderService.ts` (baris 51–98)
  - `src/app/index.tsx` (baris 28–32)
  - `src/services/orderHistoryService.ts` (baris 93)

#### Cuplikan Kode Bermasalah

```ts
// src/services/orderService.ts (Baris 51–98)
export function validateAndDeductStock(productId: string, quantity: number): Promise<number> {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      const product = productData.find((p) => p.id === productId);
      // ... validasi stok ...
      // Mutasi langsung ke array statis di memori JS:
      product.stock -= quantity;
      product.inStock = product.stock > 0;
      resolve(product.stock);
    }, 800);
  });
}

export function restoreProductStock(productName: string, quantity: number): void {
  const product = productData.find(
    (p) => p.name.toLowerCase() === productName.toLowerCase() || productName.toLowerCase().includes(p.name.toLowerCase())
  );
  if (product) {
    product.stock += quantity;
    product.inStock = product.stock > 0;
  }
}
```

```ts
// src/app/index.tsx (Baris 28–32)
useEffect(() => {
  getOrderHistory(user?.id)
    .then((orders) => setOrderCount(orders.length))
    .catch(() => setOrderCount(0));
}, [user?.id]); // Hanya jalan saat mount pertama, tidak terpanggil ulang saat kembali ke beranda
```

#### Alasan Mengapa Ini Problem Engineering
1. **State stok bersifat *ephemeral* (tidak persisten):** Data `productData` hanya hidup di RAM JavaScript. Seperti dijelaskan di Bab 1 (hal. 13), sistem operasi iOS dan Android dapat mematikan proses aplikasi di background sewaktu-waktu untuk menghemat memori/baterai. Begitu aplikasi di-reload atau dibuka ulang, seluruh stok kembali ke nilai awal (`5, 3, 0, 4`). Selain itu, mutasi stok lokal tidak tersinkron antar perangkat sehingga dua pengguna yang checkout bersamaan berisiko menyebabkan *overselling*.
2. **Tidak ada *single source of truth* & `remainingStock` terputus:** Saat mengambil data order dari Supabase di `src/services/orderHistoryService.ts` (baris 93), field `remainingStock` terpaksa di-hardcode `0` karena belum ada tabel produk/stok di Supabase.
3. **Stale UI State akibat siklus hidup navigasi (Bab 14):** Pada `src/app/index.tsx`, `useEffect` hanya berjalan saat komponen pertama kali dipasang (*mount*). Ketika user checkout di `/details` atau membatalkan pesanan di `/orders` lalu kembali ke `/`, angka badge keranjang (`orderCount`) tidak otomatis diperbarui.

#### Solusi yang Disarankan & Contoh Kode Perbaikan
1. Pindahkan katalog produk dan stok ke tabel `products` di Supabase, lalu lakukan pengurangan/pemulihan stok secara **atomik** melalui PostgreSQL RPC function agar aman dari *race condition*.
2. Gunakan `useFocusEffect` dari `expo-router` pada `src/app/index.tsx` agar `orderCount` selalu sinkron setiap layar kembali mendapat fokus.

```ts
// Solusi 1: Sinkronisasi badge setiap kali layar index mendapat fokus (src/app/index.tsx)
import { useCallback } from "react";
import { useFocusEffect } from "expo-router";

useFocusEffect(
  useCallback(() => {
    let active = true;
    getOrderHistory(user?.id)
      .then((orders) => { if (active) setOrderCount(orders.length); })
      .catch(() => { if (active) setOrderCount(0); });
    return () => { active = false; };
  }, [user?.id])
);
```

```ts
// Solusi 2: Pengurangan stok atomik di backend Supabase (src/services/orderService.ts)
const { data: remainingStock, error } = await supabase.rpc("deduct_product_stock", {
  p_product_id: order.productId,
  p_qty: order.quantity,
});
if (error) throw new Error(error.message);
```

---

### Problem #2: Offline Support Rapuh (*Silent Failure*) & Penyalahgunaan SecureStore

- **Referensi Buku:** Bab 7 (*Offline Support*, hal. 25–27) & Bab 37 (*Client-Side Data Migrations*, hal. 125)
- **Lokasi Kode:**
  - `src/services/orderHistoryService.ts` (baris 15–197)
  - `src/lib/secureStorage.ts` (baris 9–35)

#### Cuplikan Kode Bermasalah

```ts
// src/services/orderHistoryService.ts (Baris 24–57, 80–112, & 184–194)
  // 1. Menyimpan seluruh JSON array riwayat pesanan ke SecureStore
  try {
    const raw = await ExpoSecureStoreAdapter.getItem(storageKey);
    const existing: OrderReceipt[] = raw ? JSON.parse(raw) : [];
    const updated = [enrichedReceipt, ...existing.filter((o) => o.orderId !== enrichedReceipt.orderId)];
    await ExpoSecureStoreAdapter.setItem(storageKey, JSON.stringify(updated));
  } catch (err) {
    console.warn("Gagal menyimpan pesanan ke storage lokal:", err);
  }

  // 2. Jika insert ke Supabase gagal (misal offline), error ditelan tanpa retry queue
  if (userId) {
    try {
      const { error } = await supabase.from("orders").insert([{ /* ... */ }]);
      if (error) {
        console.log("Supabase orders table info:", error.message);
      }
    } catch (err) {
      console.log("Supabase insert skipped:", err);
    }
  }

  // ... pada getOrderHistory() (baris 80–84): menarik semua baris tanpa pagination
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  // ... pada deleteOrder() (baris 186–193): jika offline, gagal diam-diam
  await supabase.from("orders").delete().eq("order_id", orderId).eq("user_id", userId);
```

#### Alasan Mengapa Ini Problem Engineering
1. **Penyalahgunaan `expo-secure-store` untuk data list:** Di iOS (Keychain) dan Android (SharedPreferences terenkripsi Keystore), `SecureStore` ditujukan khusus untuk data rahasia berukuran kecil seperti *JWT token*. Android membatasi ukuran per key (~2 KB). Menyimpan JSON array riwayat pesanan yang terus bertambah ke `ExpoSecureStoreAdapter` berisiko memicu error penyimpanan ketika transaksi user menumpuk.
2. **Silent Failure & Konflik Sinkronisasi Offline (Bab 7, hal. 25–27):** Pada `saveOrder`, `updateOrderStatus`, dan `deleteOrder`, kegagalan request ke Supabase hanya di-log ke konsol tanpa dicatat ke antrean ulang (*retry queue*). Jika user menghapus atau menyelesaikan pesanan saat offline lalu membuka kembali riwayat saat online, `getOrderHistory` akan mengambil data lama dari cloud sehingga pesanan yang sudah dihapus bisa muncul kembali atau statusnya tertimpa. Selain itu, kebijakan RLS di `supabase_orders.sql` (baris 25–36) baru mendefinisikan `SELECT` dan `INSERT`, belum menyertakan policy `UPDATE` dan `DELETE` untuk user yang terautentikasi.
3. **Tanpa Pagination & Skema Migrasi (Bab 37):** Query `.select("*")` mengambil seluruh histori sekaligus tanpa `.range()` atau `.limit()`, yang akan memperlambat loading dan membebani memori/bandwidth seiring bertambahnya data.

#### Solusi yang Disarankan & Contoh Kode Perbaikan
1. Pisahkan fungsi storage: gunakan `expo-secure-store` **hanya untuk token auth**, dan pindahkan penyimpanan lokal riwayat pesanan ke `@react-native-async-storage/async-storage` atau `expo-sqlite`.
2. Terapkan **Outbox Pattern** (menyimpan antrean mutasi gagal beserta *idempotency key* untuk di-sync saat koneksi kembali), **soft-delete** (`deleted_at` timestamp), **pagination** (`.range()`), serta lengkapi policy RLS `UPDATE`/`DELETE` di `supabase_orders.sql`.

```ts
// Solusi: Query dengan pagination & soft-delete + struktur antrean Outbox
const PAGE_SIZE = 20;

export async function fetchOrdersPaginated(userId: string, page: number) {
  return supabase
    .from("orders")
    .select("*")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
}

type OutboxOperation = {
  idempotencyKey: string;
  action: "INSERT" | "UPDATE" | "SOFT_DELETE";
  orderId: string;
  payload: Record<string, unknown>;
  createdAt: string;
};
// Simpan OutboxOperation ke AsyncStorage/SQLite saat gagal, lalu flush saat koneksi online kembali.
```

---

### Problem #3: UI Performance — Nested Vertical `FlatList` di Dalam `ScrollView`

- **Referensi Buku:** Bab 32 (*Performance* — UI rendering performance, slow/frozen frames, hal. 105–108)
- **Lokasi Kode:**
  - `src/app/index.tsx` (baris 115–150)
  - `src/components/ProductCatalog.tsx` (baris 127–150)

#### Cuplikan Kode Bermasalah

```tsx
// src/app/index.tsx (Baris 115–150)
        {/* 3. SCROLLABLE CATALOG CONTENT */}
        <ScrollView
          style={s.scrollArea}
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Mobile Promo Banner Card */}
          <View style={s.promoBanner}> ... </View>

          {/* Section Title */}
          <View style={s.sectionHeader}> ... </View>

          {/* Di dalam ProductCatalog terdapat <FlatList> vertikal */}
          <ProductCatalog
            searchQuery={searchQuery}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
          />
        </ScrollView>
```

```tsx
// src/components/ProductCatalog.tsx (Baris 127–140)
      <FlatList
        key="mobile-grid-2"
        data={filtered}
        numColumns={2}
        columnWrapperStyle={s.columnWrapper}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={s.gridItem}>
            <ProductCard item={item} />
          </View>
        )}
        contentContainerStyle={s.listContent}
        showsVerticalScrollIndicator={false}
```

#### Alasan Mengapa Ini Problem Engineering
1. **Virtualisasi list mati total (`VirtualizedList`):** Pada React Native (Android & iOS), meletakkan `<FlatList>` berorientasi vertikal di dalam `<ScrollView>` berorientasi vertikal memicu runtime warning resmi: *"VirtualizedLists should never be nested inside plain ScrollViews with the same orientation"*.
2. **Risiko *Slow/Frozen Frames* & konsumsi RAM tinggi (Bab 32, hal. 106):** Karena `<ScrollView>` memberikan tinggi tak terbatas kepada komponen anaknya, `<FlatList>` kehilangan kemampuan *windowing/lazy-rendering* dan terpaksa me-render seluruh kartu produk beserta gambarnya sekaligus ke dalam memori. Pada perangkat Android spesifikasi rendah atau saat jumlah produk bertambah puluhan/ratusan, hal ini menimbulkan *dropped frames*, UI terasa patah-patah, dan konflik gestur scroll antara `ScrollView` luar dan `FlatList` dalam.

#### Solusi yang Disarankan & Contoh Kode Perbaikan
Hapus `<ScrollView>` pembungkus pada `src/app/index.tsx`, lalu kirimkan banner promo dan judul section ke dalam prop `ListHeaderComponent` milik `<FlatList>` di `ProductCatalog.tsx` sehingga seluruh layar menggunakan **satu container virtualisasi tunggal**.

```tsx
// Solusi di src/components/ProductCatalog.tsx:
interface ProductCatalogProps {
  searchQuery?: string;
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
  topBannerComponent?: React.ReactNode;
}

<FlatList
  key="mobile-grid-2"
  data={filtered}
  numColumns={2}
  columnWrapperStyle={s.columnWrapper}
  keyExtractor={(item) => item.id}
  ListHeaderComponent={
    <>
      {topBannerComponent}
      <View style={s.filterSortRow}>{/* Filter Pills & Sort */}</View>
    </>
  }
  renderItem={({ item }) => (
    <View style={s.gridItem}>
      <ProductCard item={item} />
    </View>
  )}
  contentContainerStyle={s.listContent}
  showsVerticalScrollIndicator={false}
/>
```

---

### Problem #4: Security — Secret Token Terekspos di Client & Validasi Harga/Promo Client-Side

- **Referensi Buku:** Bab 36 (*Compliance, Privacy and Security*, hal. 122–124) & Bab 12 (*Client-side Challenges*, hal. 40, 45)
- **Lokasi Kode:**
  - `src/services/marketService.ts` (baris 5, 29–44)
  - `src/services/orderService.ts` (baris 16–48, 111–138)
  - `src/components/productCard.tsx` (baris 16–29)
  - `src/app/details.tsx` (baris 55, 100–106)

#### Cuplikan Kode Bermasalah

```ts
// src/services/marketService.ts (Baris 5 & 29–43)
const TOKEN = process.env.EXPO_PUBLIC_APIFY_TOKEN; // Dibundel terbuka ke client JS bundle!
// ...
  let response = await fetch(url, {
    headers: { Authorization: `Bearer ${TOKEN}` }, // Dikirim langsung dari device user
  });

  if (response.status === 404) {
    const syncRunUrl = `${BASE_URL}/acts/${ACTOR_ID}/run-sync-get-dataset-items?clean=true&format=json`;
    response = await fetch(syncRunUrl, {
      method: "POST", // Client dapat memicu eksekusi actor scraper berbayar
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ language: "en", query: "soy sauce" }),
    });
  }
```

```ts
// src/components/productCard.tsx (Baris 16–29) — Harga dikirim lewat route params:
  const handlePress = () => {
    router.push({
      pathname: "/details" as any,
      params: {
        id: item.id,
        name: item.name,
        price: item.price.toString(),
        variant: item.variant,
        inStock: item.inStock ? "true" : "false",
        stock: item.stock.toString(),
        sizeMl: item.sizeMl ? item.sizeMl.toString() : "",
      },
    });
  };
```

```ts
// src/services/orderService.ts (Baris 28–42) — Kode promo hardcoded di sisi client:
      if (cleanCode === "MRINGIN20") {
        resolve({ code: "MRINGIN20", discountPercent: 20, description: "Promo Spesial Kecap Mringin 20%" });
      } else if (cleanCode === "MANISLEGIT") {
        resolve({ code: "MANISLEGIT", discountPercent: 10, description: "Diskon Manis Legit Nusantara 10%" });
      }
```

#### Alasan Mengapa Ini Problem Engineering
1. **Kebocoran API Token dari Binary Client (Bab 36, hal. 124):** Di Expo, seluruh environment variable dengan prefix `EXPO_PUBLIC_` disisipkan secara plaintext ke dalam JS bundle aplikasi (APK/IPA maupun Web). Siapa pun dapat membongkar bundle APK atau memantau traffic HTTP (misalnya dengan proxy/Charles/mitmproxy sebagaimana disebut di Bab 36 hal. 123) untuk mengambil `EXPO_PUBLIC_APIFY_TOKEN` dan menyalahgunakan kuota/billing Apify.
2. **Manipulasi Harga, Promo, & Hardcoded Logic (Bab 12, hal. 40 & 45; Bab 2, hal. 15):** Karena `unitPrice` dikirim lewat parameter navigasi URL (`params.price`) dan daftar kode promo di-hardcode di kode JavaScript client, pihak tidak bertanggung jawab pada perangkat yang dimodifikasi atau versi web dapat memanipulasi harga/promo sebelum disimpan ke tabel `orders`. Selain itu, menambah atau menonaktifkan kode promo memaksa developer merilis update aplikasi baru ke App Store/Play Store.

#### Solusi yang Disarankan & Contoh Kode Perbaikan
1. Pindahkan `APIFY_TOKEN` dan pemanggilan Apify API ke **Supabase Edge Function** (`get-market-products`) agar token tetap aman di server.
2. Pindahkan validasi promo, pembacaan harga produk resmi dari database, perhitungan diskon, serta pembuatan `orderId` ke Edge Function / RPC `create-order`.

```ts
// Solusi 1: Panggil Apify lewat Supabase Edge Function (src/services/marketService.ts)
export async function fetchMarketProducts(): Promise<MarketProduct[]> {
  const { data, error } = await supabase.functions.invoke<MarketProduct[]>("get-market-products");
  if (error) throw new Error(error.message || "Gagal mengambil data pasar.");
  return data ?? [];
}

// Solusi 2: Checkout terverifikasi server (src/services/orderService.ts)
export async function processOrderTransaction(order: Pick<OrderRequest, "productId" | "quantity" | "promoCode">) {
  const { data, error } = await supabase.functions.invoke<OrderReceipt>("create-order", {
    body: { productId: order.productId, quantity: order.quantity, promoCode: order.promoCode },
  });
  if (error || !data) throw new Error(error?.message || "Transaksi ditolak server.");
  return data;
}
```

---

### Problem #5: Ketiadaan Error Boundary, Automated Testing, & Optimasi App Size

- **Referensi Buku:** Bab 6 (*App Crashes*, hal. 21–23), Bab 17 (*Automated Testing*, hal. 58–61), Bab 35 (*Advanced Code Quality Checks*, hal. 119–120), & Bab 39 (*App Size*, hal. 129–130)
- **Lokasi Kode:**
  - `src/app/_layout.tsx` (baris 25, 28, 95–101)
  - `package.json` (baris 38–45)
  - `app.json` (baris 41 — `experiments.typedRoutes: true`)
  - `assets/images/products/` (6 file `.jpg`)
  - Dead code: `src/components/ModernSidebar.tsx` & `src/app/explore.tsx`

#### Cuplikan Kode & Temuan Bermasalah

```json
// package.json (Baris 38–45) — tidak ada script test maupun framework testing (Jest / RNTL)
  "scripts": {
    "start": "expo start",
    "reset-project": "node ./scripts/reset-project.js",
    "android": "expo start --android",
    "ios": "expo start --ios",
    "web": "expo start --web",
    "lint": "expo lint"
  },
```

```tsx
// src/app/_layout.tsx (Baris 23–29 & 95–101)
    if (!session && !inAuthGroup) {
      router.replace('/(auth)/login' as any); // Bypass typedRoutes dengan `as any`
    } else if (session && inAuthGroup) {
      router.replace('/' as any);
    }
// ...
export default function RootLayout() {
  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  );
} // Belum mengekspor `ErrorBoundary` untuk menangkap runtime crash UI
```

```text
Ukuran aset gambar lokal di assets/images/products/:
- kecap-asin.jpg      :   627.871 bytes (~613 KB)
- kecap-inggris.jpg   :   624.733 bytes (~610 KB)
- kecap-manis.jpg     :   648.463 bytes (~633 KB)
- kecap-pedas.jpg     :   625.137 bytes (~610 KB)
- logo-mringin.jpg    :   632.431 bytes (~618 KB)
- vintage-factory.jpg : 1.276.674 bytes (~1,22 MB)
Total 6 gambar produk = ~4,3 MB (belum termasuk `assets/images/logo-mringin.jpg` 632 KB dan `icon.png` 799 KB).
```

#### Alasan Mengapa Ini Problem Engineering
1. **App Crashes Tanpa Graceful Recovery (Bab 6 & Bab 2):** Aplikasi belum mengekspor `ErrorBoundary` (fitur bawaan Expo Router) maupun memasang *crash monitoring* (seperti Sentry/Bugsnag). Jika terjadi error render JavaScript yang tidak tertangkap (misalnya data null dari API), aplikasi langsung *force close* atau layar putih. Pada mobile, perbaikan bug di binary membutuhkan waktu review store & waktu tunggu update user (Bab 2, hal. 15).
2. **Zero Automated Testing (Bab 17, hal. 58–61):** Tidak terdapat unit test maupun integration test di seluruh direktori `src/`. Logika kritis seperti `validateAndDeductStock`, `processOrderTransaction`, `getOrderHistory`, dan *Route Guard* hanya bergantung pada pengujian manual, yang sangat rentan terhadap regresi saat kode diubah.
3. **App Size & Dead Code (Bab 39, hal. 129–130; Bab 35, hal. 119):**
   - Total ukuran gambar produk (~4,3 MB + duplikasi `logo-mringin.jpg` di `assets/images/` dan `assets/images/products/`) jauh melebihi kebutuhan kartu UI mobile (`120px`–`150px`), yang di Bab 39 (hal. 129) terbukti dapat menurunkan tingkat konversi instalasi APK di jaringan seluler lambat.
   - Masih terdapat file peninggalan iterasi lama yang tidak lagi dipakai (`src/components/ModernSidebar.tsx` dan `src/app/explore.tsx`) serta penggunaan `as any` di `router.push`/`router.replace` yang membatalkan proteksi tipe `typedRoutes` dari `app.json`.

#### Solusi yang Disarankan & Contoh Kode Perbaikan
1. Ekspor komponen `ErrorBoundary` dari `src/app/_layout.tsx` (dan integrasikan Sentry/Bugsnag untuk logging error produksi).
2. Tambahkan `jest-expo` dan `@testing-library/react-native` beserta unit test untuk `orderService.ts` dan `orderHistoryService.ts`.
3. Kompres aset gambar ke format **WebP** beresolusi sesuai kebutuhan UI (< 100 KB/gambar), hapus duplikat `logo-mringin.jpg` serta file tidak terpakai (`ModernSidebar.tsx`, `explore.tsx`), dan hilangkan cast `as any` pada `router.push`/`router.replace`.

```tsx
// Solusi 1: Ekspor ErrorBoundary bawaan Expo Router di src/app/_layout.tsx
import { Pressable, Text, View } from "react-native";
import { type ErrorBoundaryProps } from "expo-router";

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.loadingContainer}>
      <Text style={styles.loadingText}>Terjadi kesalahan tak terduga</Text>
      <Text>{error.message}</Text>
      <Pressable onPress={retry}>
        <Text>Muat Ulang</Text>
      </Pressable>
    </View>
  );
}
```

```ts
// Solusi 2: Contoh Unit Test (src/services/__tests__/orderService.test.ts)
import { validatePromoCode } from "../orderService";

test("validatePromoCode mengembalikan diskon 20% untuk kode MRINGIN20", async () => {
  const promo = await validatePromoCode("mringin20");
  expect(promo.discountPercent).toBe(20);
});
```

---

## 5. Cara Menjalankan Project Secara Lokal

### 1. Instalasi Dependensi
```bash
npm install
```

### 2. Konfigurasi Environment Variables (`.env`)
Buat file `.env` di root proyek (file ini otomatis di-ignore oleh `.gitignore` agar token tidak ikut ter-upload ke GitHub):
```env
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<supabase-anon-key>
EXPO_PUBLIC_APIFY_TOKEN=<apify-api-token>
```

### 3. Setup Tabel Database Supabase
Jalankan skrip SQL pada [`supabase_orders.sql`](./supabase_orders.sql) melalui **Supabase Dashboard → SQL Editor → Run** untuk membuat tabel `public.orders` dan mengaktifkan kebijakan **Row Level Security (RLS)**.

### 4. Menjalankan Aplikasi & Verifikasi Kualitas Kode
```bash
# Menjalankan Expo Dev Server (Android / iOS / Web)
npx expo start

# Pemeriksaan tipe TypeScript
npx tsc --noEmit

# Pemeriksaan linter ESLint
npx expo lint
```
