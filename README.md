# Codelab 4 - Database & Autentikasi (Expo SDK 58)

Proyek ini dibuat berdasarkan **Modul 4: Database & Autentikasi** Laboratorium Informatika Universitas Muhammadiyah Malang. Proyek ini mengimplementasikan seluruh Codelab 1 hingga 5 menggunakan **Expo SDK 58**, **Expo Router**, **expo-secure-store**, dan **Supabase**.

---

## 📋 Daftar Codelab & Fitur

### 1. Codelab 1: Brankas Terenkripsi (Penyimpanan Token Persisten)
- **Komponen**: `src/components/SecureVaultDemo.tsx` (diekspor juga ke `asset/SecureVaultDemo.tsx`)
- **Tujuan**: Menyimpan, memuat, dan menghapus Token Lisensi Hero secara terenkripsi menggunakan hardware storage (iOS Keychain / Android Keystore) via `expo-secure-store`. Pada platform web, otomatis fallback ke `localStorage`.
- **Fungsi**:
  - `saveAuthToken(token: string)`
  - `getAuthToken(): Promise<string | null>`
  - `deleteAuthToken()`

### 2. Codelab 2: Cloud Bridge & Pemeriksaan Kesehatan Sistem
- **File**: `src/lib/supabase.ts` dan `.env`
- **Tujuan**: Konfigurasi singleton Supabase client yang menggunakan `ExpoSecureStoreAdapter` untuk enkripsi sesi di sisi klien, serta integrasi variabel lingkungan (`EXPO_PUBLIC_SUPABASE_URL` dan `EXPO_PUBLIC_SUPABASE_ANON_KEY`).
- **Screen**: `src/app/(app)/health.tsx` (Tab *Bridge (C2)*) untuk menguji konektivitas cloud ke Supabase.

### 3. Codelab 3: Perekrutan Pahlawan (Alur Pendaftaran & Masuk)
- **File**: `src/app/(auth)/login.tsx`
- **Fitur**:
  - Alur otentikasi ganda: **Hero Recruitment (Sign Up)** dan **Command HQ Sign In (Sign In)**.
  - Metadata pengguna kustom: `callsign` dan `role: 'hero'`.
  - Sanitasi input: `.trim()`, `keyboardType="email-address"`, `autoCapitalize="none"`, `autoCorrect={false}`.
  - UX loading state & pencegahan multiple submissions.
  - Penanganan error runtime yang aman tanpa membuat aplikasi crash.

### 4. Codelab 4: Penjaga Gerbang (AuthContext & Protected Root Layout)
- **File**: `src/context/AuthContext.tsx` dan `src/app/_layout.tsx`
- **Fitur**:
  - Global `AuthContext` yang merehidrasi sesi saat peluncuran awal dan berlangganan real-time listener `supabase.auth.onAuthStateChange()`.
  - **Route Navigation Guard**:
    - Pengguna belum login dialihkan ke `/(auth)/login`.
    - Pengguna sudah login dialihkan ke `/(app)`.
    - Loading shield (`ActivityIndicator`) saat startup mencegah kedipan (*layout flicker*).
    - Fitur Sign Out yang mengunci kembali aplikasi secara instan.

### 5. Codelab 5: Papan Misi Taktis (Mengambil & Membuat Misi Cloud)
- **File**: `src/app/(app)/index.tsx` dan `codelab.sql`
- **Fitur**:
  - Operasi CRUD Supabase: `SELECT`, `INSERT`, `UPDATE`, `DELETE`.
  - **Row Level Security (RLS)**: Isolasi baris data ketat berdasarkan `auth.uid() = user_id`.
  - **Optimistic UI**: Pembaruan antarmuka secara instan sebelum respons server dengan mekanisme rollback otomatis jika terjadi kegagalan.
  - **Pull-to-refresh** dengan `RefreshControl`.

---

## 🚀 Panduan Menjalankan Proyek

### 1. Konfigurasi Supabase
1. Buat proyek di [Supabase](https://supabase.com).
2. Salin **Project URL** dan **Anon API Key** dari *Project Settings -> API*.
3. Buka file `.env` di folder `codelab4`, lalu masukkan kredensial:
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://proyek-anda.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJh...
   ```
4. Buka **SQL Editor** di Dashboard Supabase, buat query baru, lalu salin dan jalankan seluruh isi file `codelab.sql`.
5. *(Opsional untuk kemudahan demo)*: Buka Dashboard Supabase -> **Authentication** -> **Providers** -> **Email** -> Matikan opsi **Confirm email** -> Simpan.

### 2. Menjalankan Aplikasi
Jalankan salah satu perintah berikut:

```bash
# Menjalankan di Expo Go
npx expo start --go

# Atau menjalankan di browser web
npx expo start --web
```
