# Alur Aplikasi Nota Sales Mringin (Terbaru, 24 Desember 2026)

## 1. Peran
| Pihak | Tugas di aplikasi |
|---|---|
| Owner (admin) | Kelola produk, harga, stok gudang, dan akun sales; verifikasi setoran; pantau tagihan dan riwayat |
| Sales | Ambil dan kembalikan barang, distribusi ke toko, catat penjualan, retur, setor |
| Toko | Menerima barang dan nota; tidak memakai aplikasi |

## 2. Harga (kecap 240 ml)
| Komponen | Per botol |
|---|---|
| Setoran owner | Rp8.000 |
| Bagian sales | Rp1.500 |
| Harga ke toko | Rp9.500 |
| Harga jual toko (info) | Rp11.000 |

Harga disalin ke nota saat barang diserahkan.

## 3. Alur utama
```mermaid
flowchart TD
    A[Sales ambil barang dari gudang] --> B[Distribusi ke toko dan foto nota]
    B --> C{Jenis nota}
    C -->|Bayar di Awal| D[Nota Putih, selesai]
    C -->|Titip Jual| E[Nota Merah]
    E --> F[Penagihan: toko bayar botol laku]
    F --> G[Nota Putih dengan keterangan sisa]
    G --> H{Sisa botol?}
    H -->|Masih ada| F
    H -->|0| I[Selesai]
    D --> J[Setoran ke owner]
    F --> J
    J --> K[Owner verifikasi]
    A -.-> L[Kembalikan sisa ke gudang]
```

## 4. Ambil dan kembalikan barang
- Sales mengambil barang sendiri lewat Pickup Barang, tanpa konfirmasi owner. Stok langsung berpindah dari gudang ke sales.
- Sales mengembalikan sisa lewat tab Kembalikan, juga langsung tercatat.
- Salah input dapat dibatalkan di hari yang sama dan tetap tampil di riwayat.

## 5. Status nota di Daftar Nota
| Kondisi | Label | Jumlah | Nilai yang ditampilkan |
|---|---|---|---|
| Titip, belum ada pembayaran | Merah | 15 botol | Nilai titipan Rp142.500 |
| Titip, sudah bayar 10 | Putih | 15 botol • sisa 5 | Sisa titipan Rp47.500 |
| Titip, semua laku | Putih | 15 botol • habis | Dibayar Rp142.500 |
| Bayar di Awal | Putih | 15 botol | Dibayar Rp142.500 |
| Dibatalkan | Batal | dicoret | dicoret |

Aturan:
- Nota berubah putih setelah pembayaran pertama.
- Putih belum berarti selesai. Selama sisa lebih dari 0, nota tetap ada di daftar Tagihan dan tombol Catat Penjualan aktif.
- Teks "sisa" diberi warna mencolok.
- Sisa = dititip - dibayar - ditarik - rusak.
- Setiap pembayaran disimpan sebagai catatan terpisah, lengkap dengan foto nota putih.

## 6. Setoran dan verifikasi
- Setoran uang = botol yang sudah dibayar dan belum pernah disetor × Rp8.000.
- Sales melaporkan uang, sisa botol, dan botol rusak.
- Owner membandingkan dengan yang diterima, lalu memilih Konfirmasi atau Catat Selisih.
- Pencocokan barang: diambil + ditarik = diserahkan + dikembalikan + sisa + rusak.

## 7. Retur dan batal
- Bayar di Awal: botol cacat diganti baru dari stok sales.
- Titip Jual: botol pecah atau kedaluwarsa dianggap kesalahan produksi dan tidak ditagih.
- Retur disertai alasan dan foto.
- Batal wajib beralasan. Nota yang sudah dibayar atau disetor hanya dibatalkan owner.

## 8. Riwayat
| | Owner | Sales |
|---|---|---|
| Letak | Tab Stok: Produk \| Riwayat | Ikon jam di Pickup Barang |
| Isi | Ambil dan kembali semua sales | Milik sendiri |
| Filter | Sales, tanggal | Tanggal |

## 9. Aturan lain
- Satu nota bisa berisi beberapa produk.
- Isi nota hanya diubah pembuatnya. Jika tugas tagih dipindahkan owner, sales pengganti boleh menambah pembayaran.
- Data dan foto disimpan di HP saat offline, lalu dikirim dengan ID unik agar tidak ganda.

## 10. Perlu dikonfirmasi
- Layar "Serahkan Stok" milik owner diusulkan dihapus agar stok tidak tercatat dua kali.
