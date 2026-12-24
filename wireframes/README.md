# Panduan Implementasi UI & Penyesuaian Alur (Untuk AI Agent / UI Engineer)

Dokumen ini menjadi panduan utama untuk **AI Agent** yang akan mengerjakan implementasi UI di aplikasi **Nota Sales Mringin** berdasarkan mockup di folder `wireframes/` dan dokumen alur terbaru [`ALUR_TERBARU.md`](./ALUR_TERBARU.md).

---

## 1. Instruksi Wajib untuk AI Agent

1. **Implementasikan UI Terlebih Dahulu:**
   - Gunakan `screen.png` dan `code.html` di setiap subfolder `wireframes/owner/*`, `wireframes/Sales/*`, serta `wireframes/Login.png` sebagai acuan visual, tata letak, navigasi tab, dan komponen React Native / Expo.
   - Seluruh layar aplikasi harus menyesuaikan **bentuk wireframe/mockup** dan **aturan di [`ALUR_TERBARU.md`](./ALUR_TERBARU.md)**.
2. **Jaga Standar Engineering yang Sudah Dibangun:**
   - **State & Event-Driven:** Gunakan pola pub/sub (`subscribeProducts`, `subscribeNotes`, `subscribeSettlements`, `subscribeSyncStatus`) dan `useFocusEffect`, hindari mutasi state langsung.
   - **Offline-First & Storage:** Pertahankan `src/lib/localStore.ts` (SQLite + `PRAGMA user_version` + `outbox` + `media_queue`) dan `src/services/syncService.ts`.
   - **Performa UI:** Gunakan `FlatList` (tanpa nested `ScrollView`), `useMemo` / `useDeferredValue`, dan `expo-image`.
   - **Keamanan:** Semua otorisasi role (`owner` vs `sales`), validasi over-payment, dan mutasi stok tetap melalui **Supabase RLS + PostgreSQL RPC** di `supabase_schema.sql`.
   - **Testing:** Setiap perubahan logika hitungan uang/stok wajib disertai update unit test di `tests/unit/` dan lolos `npm run test:unit`, `npx tsc --noEmit`, dan `npx eslint src/`.

---

## 2. Daftar Wireframe per Role

### A. Autentikasi
- `wireframes/Login.png` — Halaman login & registrasi akun (`src/app/(auth)/login.tsx`).

### B. Layar Owner (`wireframes/owner/`)
1. `ringkasan_owner` — Dashboard ringkasan Owner (stok gudang, tagihan, setoran pending).
2. `produk_dan_harga` — Tab Stok: **Produk | Riwayat** (daftar produk & harga).
3. `form_produk` — Form tambah/ubah produk & 4 komponen harga (`factory_price`, `sales_margin`, `store_price`, `retail_price`).
4. `riwayat_aktivitas` — Riwayat ambil & kembali barang semua sales (filter sales & tanggal).
5. `akun_sales` — Daftar akun sales & toggle aktif/nonaktif (owner mengaktifkan akun sales baru).
6. `tagihan` — Daftar tagihan / nota merah & putih aktif + pemindahan tugas tagih.
7. `setoran_owner` — Daftar setoran harian dari sales.
8. `verifikasi_setoran` — Detail verifikasi setoran (bandingkan uang & stok, pilih **Konfirmasi** atau **Catat Selisih**).
9. `pengaturan` — Pengaturan & profil Owner.
10. ~~`serahkan_stok_ke_sales`~~ — **Catatan:** Sesuai Bagian 10 [`ALUR_TERBARU.md`](./ALUR_TERBARU.md), layar ini diusulkan dihapus karena pengambilan stok dilakukan langsung oleh Sales lewat `pickup_barang` agar tidak tercatat dua kali.

### C. Layar Sales (`wireframes/Sales/`)
1. `beranda_sales_modern` — Beranda Sales (stok bawaan, ringkasan tagihan, akses cepat).
2. `menu_sales` — Menu navigasi / aksi Sales.
3. `pickup_barang` — **Ambil & Kembalikan Barang** (tab Ambil dari gudang / Kembalikan sisa ke gudang, + ikon jam untuk riwayat sendiri).
4. `daftar_toko` — Daftar toko tujuan & tambah toko.
5. `distribusi_ke_toko` — Buat nota distribusi multi-item (*Bayar di Awal* atau *Titip Jual*) + foto nota.
6. `daftar_nota` — Daftar nota dengan status **Merah**, **Putih (sisa > 0)**, **Putih (habis)**, **Bayar di Awal**, dan **Batal (dicoret)**.
7. `detail_nota_merah` — Detail nota titip jual yang belum ada pembayaran (tombol Catat Penjualan, Tarik, Retur, Batal).
8. `detail_nota_putih` — Detail nota putih (baik yang sudah lunas maupun yang **sudah bayar sebagian tapi masih ada sisa**).
9. `catat_penjualan_titip` — Form catat pembayaran cicilan/pelunasan per `note_item` + foto nota putih.
10. `retur_barang` — Form retur barang cacat/rusak + alasan & foto.
11. `setoran_sales` — Form & riwayat setoran harian Sales ke Owner.
12. `pengaturan_sales` — Pengaturan & profil Sales.

---

## 3. Kondisi Kode Saat Ini & Penyesuaian yang Harus Dilakukan terhadap Alur Terbaru

Pondasi backend (`supabase_schema.sql`), domain logic (`src/services/*`), offline queue (`src/lib/localStore.ts`, `src/services/syncService.ts`), dan 21 unit test (`tests/unit/phaseA–E.test.mjs`) **sudah tersedia**, tetapi masih mengacu pada versi alur sebelumnya.

Berikut rincian **apa saja yang sudah ada** dan **apa yang perlu disesuaikan** agar sesuai dengan [`ALUR_TERBARU.md`](./ALUR_TERBARU.md):

| Area | Kondisi Implementasi Saat Ini | Penyesuaian yang Harus Dilakukan (Sesuai `ALUR_TERBARU.md`) |
| :--- | :--- | :--- |
| **1. Ambil & Kembalikan Barang (Gudang ↔ Sales)** | Masih memakai `warehouse_to_sales` yang dipicu oleh Owner di `src/app/owner/products.tsx`. | **Sales mengambil & mengembalikan barang sendiri** lewat `pickup_barang` (tanpa konfirmasi Owner). Tambahkan RPC `sales_pickup_stock`, `sales_return_to_warehouse`, dan pembatalan salah input di hari yang sama (tetap tercatat di riwayat). Hapus layar `Serahkan Stok` di sisi Owner jika sudah digantikan pickup mandiri. |
| **2. Status Warna Nota (`Merah` vs `Putih`)** | `deriveNoteColorStatus` & `refresh_consignment_completion` baru mengubah nota menjadi `WHITE` saat `sisa = 0`. | Nota Titip Jual **berubah menjadi `WHITE` setelah pembayaran pertama** (`qty_paid > 0`), **tetapi tetap `ACTIVE`** dan tetap tampil di daftar Tagihan selama `sisa > 0` (misal: `15 botol • sisa 5` dengan teks `sisa` berwarna mencolok dan tombol `Catat Penjualan` tetap aktif). |
| **3. Rumus Rekonsiliasi Barang** | `reconcileStockFormula` memakai: `diambil + ditarik = diserahkan + sisa layak + rusak`. | Tambahkan komponen **dikembalikan ke gudang** sesuai Bagian 6: `diambil + ditarik = diserahkan + dikembalikan + sisa + rusak`. |
| **4. Riwayat Aktivitas** | Belum ada layar riwayat khusus. | Implementasikan `owner/riwayat_aktivitas` (filter sales & tanggal) dan riwayat di ikon jam `Sales/pickup_barang` (filter tanggal, milik sendiri) membaca tabel `stock_movements`. |
| **5. Multi-item, Snapshot Harga, Append-Only Payment, Retur, & Offline** | Sudah terimplementasi di `supabase_schema.sql`, `calculationService.ts`, `noteService.ts`, `settlementService.ts`, `localStore.ts`, dan `syncService.ts`. | Pertahankan seluruh logika inti ini saat menyambungkan UI wireframe yang baru (termasuk foto nota putih pada setiap pembayaran cicilan di `catat_penjualan_titip`). |

---

## 4. Urutan Kerja yang Disarankan untuk AI Agent

1. **Tahap 1 — Bangun UI dari Wireframe:** Implementasikan seluruh layar Owner, Sales, dan Login di `src/app/` sesuai `wireframes/` menggunakan navigasi Expo Router dan komponen yang rapi.
2. **Tahap 2 — Update Skema & Logic Delta:** Sesuaikan `supabase_schema.sql` (RPC pickup/return gudang, pembatalan pickup hari yang sama, aturan `color_status = WHITE` setelah pembayaran pertama), `domainRules.ts`, dan `calculationService.ts` (tambah `dikembalikan` di rekonsiliasi).
3. **Tahap 3 — Hubungkan Service & Offline Queue:** Sambungkan seluruh layar baru ke `inventoryService`, `noteService`, `settlementService`, `mediaService`, dan `syncService` (pastikan operasi pickup/return juga aman saat offline).
4. **Tahap 4 — Verifikasi:** Perbarui unit test di `tests/unit/` untuk mencakup aturan terbaru, lalu pastikan `npm run test:unit`, `npx tsc --noEmit`, dan `npx eslint src/` lolos tanpa error.
