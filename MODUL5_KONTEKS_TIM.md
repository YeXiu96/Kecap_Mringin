# Konteks Proyek Kecap Mringin & Handoff Modul 5 (Untuk Tim / AI Agent)

Dokumen ini merangkum kondisi terkini aplikasi **Kecap Mringin** setelah implementasi fitur **Modul 5 bagian 1 (`expo-camera`)**, agar anggota tim lain (dan AI agent pendampingnya) memahami konteks aplikasi, fitur yang sudah ada, serta peluang integrasi fitur **Modul 5 bagian 2 (Expo Device Access di luar modul)**.

---

## 1. Gambaran Umum Aplikasi Saat Ini

**Tema Aplikasi:** Aplikasi Katalog, Pemesanan, dan Operasional Sales UMKM **Kecap Mringin** (khas Blitar: varian Manis, Asin, Inggris, Pedas).  
**Tech Stack:** Expo SDK 58 (`expo-router`, React Native, TypeScript), Supabase (`@supabase/supabase-js` + `expo-secure-store`), Apify API, dan `expo-camera`.

### Fitur yang Sudah Berjalan (Modul 1–4):
1. **Autentikasi & Route Protection (`Modul 4`):**
   - `src/app/(auth)/login.tsx`: Sign Up & Sign In via Supabase Auth (dengan validasi & loading state).
   - `src/lib/secureStorage.ts` & `src/lib/supabase.ts`: Penyimpanan token sesi terenkripsi menggunakan `expo-secure-store` (fallback `localStorage` di web).
   - `src/context/AuthContext.tsx`: Global `AuthProvider` (`user`, `session`, `isLoading`, `lastEvent`, `signOut`) dengan `getSession()` dan `onAuthStateChange()`.
   - `src/app/_layout.tsx`: Route guard berbasis `useSegments()` agar halaman utama, detail, market, dan camera hanya dapat diakses setelah login.
2. **Katalog & External API (`Modul 1–3`):**
   - `src/app/index.tsx` & `src/components/ProductCatalog.tsx`: Pencarian dan daftar produk Kecap Mringin (memakai data lokal `src/constants/productData.ts` + skema SQL siap pakai di `scripts/supabase_schema.sql`).
   - `src/app/market.tsx` & `src/services/marketService.ts`: Pengambilan data produk dari Apify REST API.
   - `src/app/details.tsx` & `src/services/orderService.ts`: Simulasi transaksi pemesanan asinkron (validasi stok, kupon promo `MRINGIN20` / `MANISLEGIT`, dan modal **Struk Transaksi**).

---

## 2. Hal yang Baru Ditambahkan (Modul 5 — Bagian In-Module: `expo-camera`)

Implementasi kamera ditujukan untuk mendukung **dokumentasi pegawai/sales lapangan** (contoh kasus: memfoto nota/bon pengiriman di toko mitra dan mencatat keterangan bon secara ringkas).

### File yang Ditambahkan / Diubah:
- **`package.json`**: Menambahkan dependensi `"expo-camera": "~58.0.14"`.
- **`src/app/camera.tsx`** *(Baru — menggunakan struktur section-based Modul 5)*:
  - **Manajemen Izin:** Menggunakan `useCameraPermissions()` dengan pola *multiple return* (tampilan loading saat `permission === null`, layar permintaan izin saat `!permission.granted`).
  - **Kontrol Kamera (`<CameraView>`):**
    - Live preview dengan ukuran penuh (`flex: 1`) dan `onCameraReady`.
    - Tombol **Ganti Kamera** (`facing`: `"back"` ↔ `"front"`).
    - Tombol **Flash/Torch** (`enableTorch`, aktif saat kamera belakang).
    - Tombol **Ambil Foto** (`cameraRef.current.takePictureAsync({ quality: 0.7 })`).
  - **Implementasi Kasar Catatan Bon Sales (Sementara):**
    - Setelah foto diambil, pengguna masuk ke tampilan preview foto + form input sederhana:
      - `storeName` (Nama Toko, mis. `"Toko A"`).
      - `bonNote` (Catatan bon kasar, mis. `"Bon 5 dus Kecap Manis, tempo 14 hari"`).
    - Data disimpan sementara di state lokal React (`savedDocs: SalesDocNote[]`) dengan interface:
      ```ts
      export interface SalesDocNote {
        id: string;
        storeName: string;
        note: string;
        photoUri: string;
        facing: CameraType;
        createdAt: string;
      }
      ```
    - Tab **"Catatan (N)"** menampilkan daftar dokumentasi bon yang sudah dibuat pada sesi tersebut (thumbnail foto, nama toko, catatan, timestamp, tipe kamera, serta tombol hapus).
- **`src/app/_layout.tsx`**: Mendaftarkan route `<Stack.Screen name="camera" options={{ title: "Dokumentasi Sales & Bon", headerBackTitle: "Kembali" }} />`.
- **`src/app/index.tsx`**: Menambahkan tombol **`📸 Catatan Bon Sales`** di halaman utama untuk menuju `/camera`.

---

## 3. Aturan Modul 5 untuk Fitur Kedua (Jatah Teman)

Berdasarkan kriteria penilaian **Tugas Pekan Demo Modul 5**:
- **Wajib menggunakan minimal 1 library Expo Device Access di luar modul**.
- **Dilarang memilih** library yang sudah dibahas di modul, yaitu:
  - ❌ `expo-location`
  - ❌ `expo-camera`
  - ❌ `expo-document-picker`
- Harus dapat dijalankan di **Expo Go** (`npx expo start --go`) pada HP fisik, tidak merusak fitur Modul 1–4 maupun `src/app/camera.tsx`, serta alur logikanya jelas untuk dokumentasi **PDF 5–10 halaman** dan sesi *live coding*.

---

## 4. Saran Fitur untuk Pengembangan Selanjutnya (Out-of-Module Device Access)

Berikut opsi library Expo Device Access di luar modul yang paling relevan dengan alur **Kecap Mringin** dan **Dokumentasi Sales (`src/app/camera.tsx`)** maupun **Pemesanan (`src/app/details.tsx`)**:

### Opsi 1: `expo-media-library` + `expo-sharing` *(Sinergi langsung dengan `src/app/camera.tsx`)*
- **Masalah saat ini:** Foto bon di `src/app/camera.tsx` baru disimpan sebagai URI cache sementara (`photoUri`) di state memori dan belum bisa disimpan permanen ke galeri HP atau dikirim ke admin/atasan.
- **Implementasi yang disarankan:**
  - Gunakan `expo-media-library` (`MediaLibrary.requestPermissionsAsync()` & `MediaLibrary.createAssetAsync(photoUri)`) agar tombol **"Simpan ke Galeri"** menyimpan foto bukti bon secara permanen ke galeri HP sales (sekalian mendemonstrasikan alur permission runtime!).
  - Dan/atau gunakan `expo-sharing` (`Sharing.isAvailableAsync()` & `Sharing.shareAsync(photoUri)`) agar sales bisa langsung membagikan foto bon toko ke WhatsApp/grup kantor.
- **Titik integrasi:** Pada kartu preview foto maupun setiap item `savedDocs` di `src/app/camera.tsx`.

### Opsi 2: `expo-haptics` *(Feedback Fisik Interaktif di Seluruh Aplikasi)*
- **Implementasi yang disarankan:**
  - Getar halus (`Haptics.selectionAsync()` / `ImpactFeedbackStyle.Light`) saat menekan tombol `+`/`-` kuantitas botol di `src/app/details.tsx` atau saat berpindah tab di `src/app/camera.tsx`.
  - Getar sukses (`NotificationFeedbackType.Success`) saat catatan bon berhasil disimpan, kupon promo valid, atau pesanan dikonfirmasi.
  - Getar peringatan/error (`NotificationFeedbackType.Error`) saat stok habis, promo ditolak, atau input nama toko kosong.
- **Tips Demo:** Karena getar tidak terlihat secara visual oleh asisten, tambahkan pengaturan toggle **"Haptic Feedback: ON/OFF"** dan indikator status mini di UI agar mudah dibuktikan dan dimodifikasi saat *live coding*.

### Opsi 3: `expo-notifications` *(Local Notification untuk Status Pesanan / Pengingat Sales)*
- **Implementasi yang disarankan:**
  - Minta izin notifikasi (`Notifications.requestPermissionsAsync()`) dan atur `setNotificationHandler`.
  - Picu **Local Notification** (`Notifications.scheduleNotificationAsync`) ketika:
    - Pesanan di `src/app/details.tsx` berhasil dibuat (`"Pesanan #KM-xxxxxx dikonfirmasi!"`), atau
    - Sales menyimpan catatan bon di `src/app/camera.tsx` (mis. pengingat jatuh tempo/tindak lanjut toko).
- **Catatan Penting Expo Go (SDK 53–58):** Di Expo Go Android, *remote push notification* tidak tersedia, tetapi **Local Notification berjalan penuh tanpa perlu development build**.

### Opsi 4: `expo-sensors` (`Accelerometer`) *(Fitur Interaktif Katalog)*
- **Implementasi yang disarankan:**
  - Fitur **"Goyangkan HP (Shake) untuk Promo / Rekomendasi Varian Kecap"** di `src/app/index.tsx` menggunakan `Accelerometer.addListener(...)`.
  - Pastikan memanggil `subscription.remove()` pada cleanup `useEffect` agar tidak terjadi kebocoran memori / baterai boros.

---

## 5. Catatan Teknis Tambahan untuk Tim
- **File `.env`**: Diperlukan `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, dan `EXPO_PUBLIC_APIFY_TOKEN` secara lokal agar login Supabase dan Apify berjalan penuh.
- **Skema Database**: Jika ingin menaikkan fitur catatan bon sales dari state sementara (`savedDocs`) ke database cloud di Modul 5/6, polanya dapat mengikuti tabel `orders` di `scripts/supabase_schema.sql` (misal membuat tabel `sales_notes` dengan RLS `auth.uid() = user_id`).
- **Pengujian Kamera**: Fitur kamera (`expo-camera`) wajib dites pada **perangkat fisik (Android/iOS) dengan Expo Go**; simulator/web tidak selalu mendukung kontrol kamera penuh dan flash/torch.
