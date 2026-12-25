# DESIGN.md — Nota Sales Mringin (Wireframe Material Design 3 Contract)

Kontrak desain tunggal untuk seluruh layar Login, Owner, dan Sales di aplikasi **Nota Sales Mringin** (Expo SDK 58), mengikuti seluruh mockup resmi di folder `wireframes/`.

## 1. Palet Warna (`src/constants/theme.ts`)
| Role | Token | Hex | Fungsi |
| :--- | :--- | :--- | :--- |
| Primary | `primary` | `#3D4FB5` | Header utama, kartu hero, tombol primer pil, tab aktif |
| Primary Container | `primaryContainer` | `#E8EBFA` | Latar pill tab aktif, lingkaran ikon, tombol sekunder |
| Surface | `surface` | `#F7F8FC` | Latar lembar konten (`borderTopRadius: 28`) |
| Card | `card` | `#FFFFFF` | Kartu data (`borderRadius: 18`, border `#E6E9F4`) |
| Ink Primary | `onSurface` | `#1F1F1F` | Judul, angka utama, label tegas |
| Ink Muted | `muted` | `#5F6377` | Metadata tanggal, alamat, sub-label |
| Nota Merah / Danger | `error` / `errorBg` | `#C62828` / `#FDECEC` | Nota Merah, teks `sisa` mencolok, selisih, tombol keluar |
| Lunas / Success | `success` / `successBg` | `#1B7F4B` / `#E8F5EE` | Nota terbayar, setoran cocok, kembali gudang, akun aktif |
| Aksi & Pending | `warning` / `warningBg` | `#F5A623` / `#FEF4E1` | FAB kuning `+ Distribusi`, status menunggu, banner offline |

## 2. Tipografi & Ikonografi (Google Fonts Material Design)
- **Font (`@expo-google-fonts/poppins`, dimuat via `expo-font` di `src/app/_layout.tsx`):**
  - `Poppins_400Regular`, `Poppins_500Medium`, `Poppins_600SemiBold`, `Poppins_700Bold`, `Poppins_800ExtraBold` sesuai `wireframes/*/code.html`.
  - Seluruh nominal rupiah dan jumlah botol memakai `fontVariant: ["tabular-nums"]`.
- **Ikon (`src/components/app-icon.tsx`):**
  - Seragam menggunakan **Google Material Icons** (`@expo/vector-icons/MaterialIcons`) di Android, iOS, dan Web tanpa emoji.
- **Modal Form:** Menggunakan komponen lintas-platform `FormSheetModal` di `src/components/wireframe-shell.tsx`.
