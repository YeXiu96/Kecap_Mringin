---
name: "Nota Sales Mringin"
description: "Aplikasi mobile Android untuk UMKM kecap Mringin — terbaca di bawah matahari, bisa dipakai satu tangan, angka uang dan botol paling menonjol."
---

# DESIGN.md: Nota Sales Mringin

## Produk
Aplikasi mobile Android untuk UMKM kecap Mringin. Sales memakainya di lapangan untuk mendistribusikan kecap ke toko, memfoto nota, menagih, dan menyetor. Owner (admin) mengelola stok, harga, dan setoran. Seluruh teks antarmuka berbahasa Indonesia.

Prinsip: terbaca di bawah matahari, bisa dipakai satu tangan, isian sesedikit mungkin, angka uang dan botol paling menonjol.

## Warna
| Token | Hex | Pemakaian |
|---|---|---|
| Primer (Biru) | #3D4FB5 | Tombol utama, header, navigasi aktif |
| Aksen (Kuning) | #F5A623 | Tombol aksi tengah, offline, menunggu kirim (teks gelap) |
| Latar | #F7F8FC | Latar layar |
| Permukaan Kartu | #FFFFFF | Kartu, navbar, dan kolom isian |
| Teks | #1F1F1F | Teks utama |
| Teks sekunder | #5F6377 | Keterangan |
| Merah nota | #C62828 | Nota merah (belum dibayar), batal |
| Hijau | #1B7F4B | Berhasil, setoran cocok |

Status selalu memakai warna **dan** label teks:
- Nota Merah: isi merah, teks putih.
- Nota Putih: latar putih, garis tepi gelap, teks gelap.
- Batal: abu-abu, teks dicoret.

```yaml
colors:
  primary: "#3D4FB5"
  on-primary: "#FFFFFF"
  primary-container: "#E8EBFA"
  on-primary-container: "#3D4FB5"
  surface: "#F7F8FC"
  surface-card: "#FFFFFF"
  on-surface: "#1F1F1F"
  surface-container-low: "#F7F8FC"
  surface-container: "#FFFFFF"
  surface-container-high: "#E8EBFA"
  on-surface-variant: "#5F6377"
  outline: "#5F6377"
  outline-variant: "#E2E5F1"
  error: "#C62828"
  error-container: "#FDECEC"
  on-error: "#FFFFFF"
  success: "#1B7F4B"
  success-container: "#E8F5EE"
  on-success: "#FFFFFF"
  warning: "#F5A623"
  warning-container: "#FEF4E1"
  on-warning: "#1F1F1F"
  kecap: "#3D4FB5"
  latar: "#F7F8FC"
  permukaan: "#FFFFFF"
  merah-nota: "#C62828"
  hijau: "#1B7F4B"
  kuning: "#F5A623"
```

## Tipografi
Poppins. Judul layar 22 semibold, angka utama 28 bold, isi 16, keterangan 14. Format uang: Rp142.500.

```yaml
typography:
  display-md:
    fontFamily: "Poppins"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Poppins"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Poppins"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
  body-lg:
    fontFamily: "Poppins"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
  body-md:
    fontFamily: "Poppins"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
  label-lg:
    fontFamily: "Poppins"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
  label-md:
    fontFamily: "Poppins"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
  label-sm:
    fontFamily: "Poppins"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
```

## Bentuk dan jarak
- Grid 8 px, tepi layar 16 px.
- Sudut tombol dan kolom 8 px, kartu 12–16 px, lembar konten atas 28 px.
- Target sentuh minimal 48 px.
- Tanpa gradasi, bayangan lembut.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  page-margin: 16px
  touch-min: 48px
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  sheet: 28px
  full: 9999px
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Komponen
- Kartu nota: nama toko, tanggal, jumlah botol, total, label status.
- Stepper jumlah: tombol minus dan plus besar, angka bisa diketik.
- Area foto nota: kotak besar berikon kamera, menjadi pratinjau setelah difoto.
- Banner offline: "Tersimpan di HP, menunggu sinyal" dengan jumlah data.

## Navigasi
- Sales: Tab bar 5 slot (Beranda, Toko, tombol aksi bulat tengah 56 px "Distribusi", Nota, Setoran). Item aktif ditandai bubble latar primer muda (`primary-container`), warna primer, dan titik kecil di bawah label.
- Owner: Ringkasan, Stok, Setoran, Tagihan, Lainnya. Item aktif ditandai bubble latar primer muda (`primary-container`) dan warna primer.
- Header: judul di kiri, tombol kembali di layar turunan.

## Harga acuan
Kecap 240 ml: harga ke toko Rp9.500, setoran owner Rp8.000, bagian sales Rp1.500.
