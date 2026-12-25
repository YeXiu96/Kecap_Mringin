# Nota Sales Mringin

Aplikasi pencatatan distribusi, titip jual (Nota Merah / Nota Putih), stok gudang, dan setoran harian untuk distribusi **Kecap Mringin** di Android, iOS, dan Web (Expo SDK 58 + Supabase).

## Peran Pengguna

Aplikasi ini memakai satu layar masuk untuk dua peran:

- **Owner (`owner`):** mengelola produk dan harga, mengaktifkan akun sales, memantau riwayat ambil/kembali barang, memindahkan tugas penagihan (*handover*), dan memverifikasi setoran harian.
- **Sales (`sales`):** mengambil stok dari gudang atau mengembalikan sisa layak, mencatat toko langganan, membuat Nota Merah (titip jual) atau Nota Putih (bayar di awal), mencatat pembayaran/penarikan/retur, dan mengirim laporan setoran harian.

## Prasyarat

- Node.js 20+ dan npm
- Project **Supabase** aktif (URL dan Anon Key)
- Expo Go (untuk uji cepat di HP) atau browser modern untuk Web

## Menjalankan Aplikasi

### 1. Pasang dependensi

```bash
npm install
```

### 2. Atur environment variable

Buat file `.env` di root project (file ini diabaikan oleh `.gitignore`):

```env
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<supabase-anon-key>
```

Jangan menaruh secret key atau token API pihak ketiga pada variabel berawalan `EXPO_PUBLIC_`, karena nilainya ikut masuk ke bundle aplikasi.

### 3. Pasang skema database & storage di Supabase

Buka **Supabase Dashboard → SQL Editor**, lalu jalankan seluruh isi [`supabase_schema.sql`](./supabase_schema.sql). Skrip ini idempoten (aman dijalankan ulang) dan menyiapkan:

- Seluruh tabel (`profiles`, `products`, `stores`, `sales_inventory`, `notes`, `note_items`, `note_payments`, `returns`, `settlements`, `stock_movements`) beserta RLS dan index.
- Seluruh fungsi RPC atomik untuk stok, nota, pembayaran, retur, setoran, handover, dan ringkasan dashboard Owner.
- Bucket Storage privat `mringin-media` untuk foto nota fisik, bukti pembayaran, dan barang retur.

### 4. Akun Owner & Uji Coba

Untuk lingkungan uji coba yang sudah terpasang, akun **Owner** yang digunakan adalah:

- **Email Owner:** `owner@mringin.id`
- **Password:** `123456789`

Jika memasang di project Supabase baru, setiap pendaftaran lewat aplikasi otomatis masuk sebagai `role = 'sales'` dan `is_active = false`:

1. Jalankan aplikasi (`npx expo start`) dan daftar akun pertama lewat tab **Daftar Sales** (misalnya `owner@mringin.id`).
2. Jalankan query berikut satu kali di **Supabase SQL Editor**:

```sql
update public.profiles
set role = 'owner', is_active = true
where id = (
  select id from auth.users where email = 'owner@mringin.id'
);
```

3. Login kembali di aplikasi dengan akun tersebut untuk masuk ke tampilan **Owner**. Setelah itu, Owner bisa mengaktifkan akun sales lain langsung dari menu **Pengaturan → Kelola akun sales**.

### 5. Jalankan dev server

```bash
npx expo start          # Pilih Android, iOS, atau Web
npx expo start --web    # Langsung jalankan versi Web
```

## Alur Kerja Utama

### Alur Owner
1. **Stok & Riwayat (`/owner/products`):** tekan `+` untuk menambah produk beserta stok gudang, setoran owner, bagian sales, harga ke toko, dan harga jual toko. Buka tab **Riwayat** untuk memantau ambil/kembali barang seluruh sales.
2. **Akun Sales (`/owner/accounts`):** aktifkan atau nonaktifkan akses sales melalui switch.
3. **Daftar Tagihan (`/owner/handover`):** lihat seluruh nota titip jual yang masih memiliki sisa (`sisa > 0`), baik Nota Merah maupun Nota Putih sebagian, lalu tekan **Pindah Tugas** jika penagihan perlu dialihkan ke sales lain.
4. **Setoran Sales (`/settlements`):** ketuk setoran berstatus `MENUNGGU` untuk memilih **Konfirmasi Cocok** atau **Catat Selisih**.

### Alur Sales
1. **Pickup Barang (`/sales/pickup`):** ambil stok dari gudang (**Ambil dari Gudang**) atau kembalikan sisa layak (**Kembalikan Sisa**). Salah input di hari yang sama bisa dibatalkan lewat ikon riwayat di pojok kanan atas.
2. **Daftar Toko (`/sales/stores`):** cari toko atau tekan `+` untuk mendaftarkan toko baru.
3. **Buat Nota (`/notes/create`):** tekan `+ Nota` di bilah navigasi bawah, pilih toko, pilih **Titip Jual** (Nota Merah) atau **Bayar di Awal** (Nota Putih), atur jumlah botol per produk, lampirkan foto nota fisik (opsional), lalu simpan.
4. **Detail Nota (`/notes/[id]`):** pada Nota Titip Jual aktif, catat **Catat Penjualan**, **Tarik Sisa**, atau **Retur**. Nota berubah menjadi Putih sejak pembayaran pertama, dan baru selesai ketika `sisa = 0`. Foto bukti yang tersimpan dapat diketuk untuk diperbesar.
5. **Setoran Harian (`/settlements`):** cek nominal **Wajib setor owner**, **Bagian sales**, **Sisa layak**, dan **Rusak**, lalu tekan **Kirim Laporan Setoran**.

## Perilaku Offline & Sinkronisasi

- Daftar produk, stok bawaan, toko, nota, setoran, dan profil disimpan di HP agar aplikasi tetap bisa dibuka dan dibaca tanpa sinyal.
- Setiap transaksi (pickup, nota, pembayaran, penarikan, retur, setoran) **disimpan dulu ke antrean SQLite, baru dikirim**. Karena itu transaksi tidak hilang walaupun aplikasi mati saat mengirim. Pengiriman berurutan dan memakai id unik, sehingga percobaan ulang tidak mencatat dua kali.
- Transaksi yang belum terkirim langsung dihitung di layar (stok, sisa titipan, setoran) dan diberi tanda **Menunggu kirim**.
- Gangguan jaringan, error server, dan sesi yang habis dicoba ulang otomatis (jeda 5–60 detik). Yang ditolak aturan bisnis diberi tanda **Gagal kirim** beserta alasannya.
- Pembayaran, penarikan, dan retur hanya bisa dicatat pada nota yang sudah terkirim. Pembatalan nota dan penambahan toko membutuhkan sinyal.
- Anda bisa memicu sinkronisasi manual kapan saja dari **Pengaturan → Sinkronkan Sekarang**.

## Pemecahan Masalah

- **Tidak bisa login setelah mendaftar:** periksa **Supabase Dashboard → Authentication → Providers → Email**. Jika **Confirm email** aktif, klik tautan konfirmasi di email terlebih dahulu (atau matikan opsi tersebut selama masa uji coba).
- **Muncul layar "Akun Menunggu Aktivasi":** akun sales belum diaktifkan. Minta Owner membuka menu **Akun Sales** dan mengaktifkan akun Anda, lalu ketuk **Cek Status Aktivasi**.
- **Error `stock_movements_movement_type_check` saat Pickup:** tabel `stock_movements` berasal dari skema lama. Jalankan ulang [`supabase_schema.sql`](./supabase_schema.sql) di Supabase SQL Editor untuk memperbarui constraint dan kolom pembatalan.
- **Foto gagal diunggah (`Bucket not found` / RLS error):** pastikan bagian Storage di [`supabase_schema.sql`](./supabase_schema.sql) sudah dijalankan sehingga bucket `mringin-media` dan policy-nya tersedia.

## Perintah Verifikasi

```bash
npx tsc --noEmit        # Pemeriksaan tipe TypeScript
npx eslint src/         # Pemeriksaan lint ESLint
npm run test:unit       # Menjalankan 22 unit test aturan bisnis & offline sync
npm run test:nota       # Menguji antrean nota dengan gangguan jaringan pada supabase_schema.sql asli
```

Kontrak visual dan tipografi (**Wireframe Material Design 3** — `Poppins` + Google Material Icons) didokumentasikan di [`DESIGN.md`](./DESIGN.md).
