# Daftar periksa uji manual

Acuan: `docs/design/Main.dc.html` dan `Owner.dc.html`. Bila tampilan atau teks berbeda dari desain, catat sebagai temuan.

## Persiapan

```
pnpm install
pnpm dev:api:mem     # terminal 1: API + data contoh "Kedai Pelita" di memori (data hilang saat dihentikan)
pnpm dev:web         # terminal 2: PWA di http://localhost:5173
```

Aktivasi perangkat (tautan sekali pakai; membuat tautan laci baru mencabut tablet laci sebelumnya):

```
curl -s -X POST "localhost:8787/__dev/link?kind=register"   # tablet kasir
curl -s -X POST "localhost:8787/__dev/link?kind=owner"      # HP pemilik
```

Buka `http://localhost:5173/aktivasi?t=<token>`. Alamat langsung kembali ke `/` (layar masuk).
Gunakan Chrome, lebar jendela ≥ 768 px untuk tablet (DevTools: iPad / 1180×780); lebar 390 px untuk HP pemilik.

Akun uji:

| Pengguna | Peran | PIN | Jadwal |
| --- | --- | --- | --- |
| Dimas Pratama | Kasir | 1111 | Pagi 07:00–15:00 |
| Rina Lestari | Kasir | 2222 | Siang 15:00–23:00 |
| Hendra Wijaya | Pemilik | 9999 | Akses penuh |

Mengulang dari nol: hentikan dan jalankan ulang `pnpm dev:api:mem`, lalu hapus data situs `localhost:5173` (DevTools → Application → Clear site data) dan aktifkan lagi.

## 1. Layar masuk dan kerangka

- [ ] Tiga kartu pengguna dengan peran, jadwal, dan chip status ("Jadwal sekarang" / "Di luar jadwal" / "Pemilik" / "Shift berjalan").
- [ ] Tombol angka tidak aktif sebelum memilih pengguna. Titik PIN terisi per digit; Hapus dan Kosongkan bekerja.
- [ ] PIN salah: "PIN tidak sesuai. Silakan coba kembali."
- [ ] Lima kali salah: "Terlalu banyak percobaan. Coba lagi dalam 5 menit."
- [ ] Masuk benar: toast "Selamat bertugas, <nama depan>." Bilah atas: nama usaha, "Kasir: … · Shift belum dibuka", jam, pil jaringan, Keluar.
- [ ] Masuk di luar jadwal tercatat di Audit (lihat bagian 7).
- [ ] Navigasi kasir: Jual, Riwayat, Shift. Pemilik: Riwayat, Shift, Ringkasan, Audit.
- [ ] Lebar < 768 px sebagai kasir: hanya kalimat "Gunakan tablet atau layar yang lebih lebar untuk kasir."

## 2. Shift

- [ ] Masuk sebagai Dimas: tanpa shift, layar Shift menampilkan formulir "Modal awal laci" (bawaan 200000) dan tombol Buka shift.
- [ ] Buka shift: toast "Shift dibuka. Selamat bertugas."; bilah atas "Shift Pagi sejak HH:MM".
- [ ] Layar Jual: sebelum shift dibuka, tombol bayar terkunci dengan teks "Buka shift terlebih dahulu".
- [ ] Kas masuk dan kas keluar dengan keterangan; log kas bertambah; saldo seharusnya = modal + penjualan tunai + kas masuk − kas keluar. Penjualan non-tunai muncul di rekap QRIS/Debit/Transfer, bukan di kas.
- [ ] Keluar lalu masuk sebagai Rina saat shift Dimas berjalan: pembukaan shift diblokir dengan pesan oranye satu shift per laci.
- [ ] Tutup shift: isi kas fisik. Teks selisih: "Sesuai. Tidak ada selisih kas." / "Selisih kurang Rp… dari saldo seharusnya" / "Selisih lebih Rp… dari saldo seharusnya".
- [ ] Setelah tutup shift kasir keluar otomatis; layar masuk menampilkan catatan selisih dan "Laporan telah dikirim ke pemilik."
- [ ] Pemilik: layar Shift berisi "Daftar shift hari ini" (Kasir, Mulai, Selesai, Modal awal, Selisih kas, Status Berjalan/Ditutup).

## 3. Jual (alur kasir)

- [ ] Grid produk, chip kategori, pencarian (nama, SKU, barcode; Enter pada barcode persis langsung menambah), toggle foto/ringkas.
- [ ] Ketuk produk tanpa modifier: masuk keranjang. Tombol − / + mengubah jumlah; hapus baris memunculkan "Urungkan" selama ±4,5 detik.
- [ ] Produk bermodifier (mis. Kopi Susu): lembar Ukuran / Gula / Tambahan; harga Besar +4rb, Shot tambahan +5rb, Susu oat +6rb; detail tampil di baris keranjang.
- [ ] Diskon 10%: total dihitung ulang.
- [ ] Tahan pesanan, panggil dari Antrean; menukar saat keranjang terisi menahan pesanan yang sedang berjalan.
- [ ] Tiga ketukan tunai: Bayar → Uang pas → Terima tunai. Saran uang pas dan pembulatan 10rb/50rb/100rb benar; kembalian benar.
- [ ] Layar "Pembayaran berhasil": nomor struk `#n`, jam, metode, Kembalian / Total dibayar.
- [ ] QRIS: kode tampil, konfirmasi manual "Dana QRIS telah diterima"; berlaku 5 menit lalu dibuat ulang.
- [ ] Debit dan Transfer: tombol konfirmasi tidak aktif sampai referensi diisi; referensi tampil di struk dan Riwayat. Teks rekening transfer persis desain.
- [ ] Keranjang dan antrean dikosongkan saat login dan logout.

## 4. Struk, cetak, WhatsApp

- [ ] "Cetak struk" → toast "Struk dikirim ke printer Bluetooth." dan label menjadi "Struk dicetak". (Tanpa printer fisik: Chrome meminta memilih perangkat Bluetooth; batal = toast gagal cetak, transaksi tetap tersimpan. Gagal cetak adalah tambahan yang menunggu persetujuan.)
- [ ] "Kirim ke WhatsApp" membuka `wa.me` berisi teks struk; toast "Tautan struk digital disiapkan untuk dikirim."
- [ ] Struk: lebar 300 px, nama usaha, `#n`, waktu `dd/mm/yyyy HH:MM`, Kasir, baris `qty x harga`, TOTAL, metode, Ref bila ada, "Terima kasih".

## 5. Riwayat

- [ ] Kasir hanya melihat transaksinya sendiri ("Transaksi atas nama …"); pemilik "Seluruh kasir". Hanya hari ini, terbaru di atas.
- [ ] Filter Semua / Tunai / Non-tunai / Void; kosong: "Tidak ada transaksi untuk filter ini."
- [ ] Ikon struk membuka dialog "Struk transaksi" dengan harga saat transaksi; "Cetak struk" mencetak ulang.

## 6. Void

Sebagai Dimas, di Riwayat:
- [ ] Ikon tempat sampah merah pada tiap baris; hover merah muda.
- [ ] Dialog "Void transaksi #n": teks "Nilai transaksi Rp… Transaksi tidak dihapus; statusnya menjadi Void dan tercatat di log audit."
- [ ] Enter tanpa alasan: "Pilih atau tulis alasan terlebih dahulu." Alasan: Salah input / Pelanggan membatalkan / Retur barang, atau teks bebas.
- [ ] PIN salah: "PIN tidak sesuai. Silakan coba kembali." PIN benar (1111): dialog "Permintaan telah dikirim" → Mengerti.
- [ ] Baris berubah: "Void menunggu persetujuan (alasan) · …"; tombol void nonaktif; transaksi tetap aktif (masih terhitung di Shift). Muncul di filter Void.

Sebagai Hendra (pemilik):
- [ ] Tidak ada tombol void; pada baris menunggu ada Setujui dan Tolak.
- [ ] Tolak: toast "Permintaan void #n ditolak."; baris aktif lagi dan kasir dapat mengajukan ulang.
- [ ] Setujui: toast "Void #n disetujui."; total dicoret, ringkasan "Void disetujui · …", status Void di struk (banner *** VOID ***); tidak lagi dihitung di Ringkasan dan kas shift.
- [ ] Transaksi tidak pernah hilang dari daftar (filter Semua).

## 7. Audit dan Ringkasan (pemilik, tablet)

- [ ] Audit: judul "Log audit", subjudul "Login, shift, kas, dan pembatalan transaksi tercatat permanen dan tidak dapat diubah."; hanya hari ini, terbaru di atas; teks baris: Login berhasil, Login di luar jadwal (…), Logout, Shift dibuka…, Kas masuk/keluar…, Permintaan void…, Menyetujui void…, Menolak void…, Shift ditutup….
- [ ] Ringkasan: Omzet, Jumlah transaksi, Rata-rata, Laba kotor cocok dengan hitungan tangan dari penjualan yang dibuat; Omzet per jam (jam berjalan lebih tua), Produk terlaris, Metode pembayaran dengan persen. Void tidak dihitung.

## 8. HP pemilik (Owner)

Aktifkan tautan `kind=owner` di jendela 390 px (atau profil perangkat HP), masuk sebagai Hendra.
- [ ] "Semua gerai · <hari tanggal>", "Ringkasan bisnis", pilihan Hari ini / 7 hari, kartu gelap "Omzet hari ini" dan "n transaksi di 1 gerai".
- [ ] "Per gerai": ketuk membuka/menutup; rincian transaksi, rata-rata, Terlaris, teks laci ("Laci pas, tidak ada selisih" / "Selisih laci kurang Rp…").
- [ ] "Perlu tindak lanjut": muncul kartu merah bila ada selisih kas kurang hari ini, kartu oranye bila ada permintaan void menunggu.
- [ ] Matikan jaringan lalu muat ulang: laporan terakhir tetap tampil.

## 9. Offline

Gunakan DevTools → Network → Offline (atau hentikan `pnpm dev:api:mem`).
- [ ] Pil jaringan berubah menjadi "Offline · n tertunda" dalam ±8 detik; kembali "Online" saat pulih.
- [ ] Penjualan tunai, debit, dan transfer tetap berjalan; layar sukses menampilkan "Tersimpan di perangkat. Akan disinkronkan saat koneksi tersedia."
- [ ] QRIS offline: tombol konfirmasi nonaktif dan teks "QRIS memerlukan koneksi internet. Perangkat sedang offline; gunakan metode lain."
- [ ] Login tetap bisa offline. Muat ulang saat offline: aplikasi terbuka (PWA) dan antrean tertunda tidak hilang.
- [ ] Ajukan void saat offline: dialog terkirim, baris "menunggu"; setelah online, permintaan terkirim.
- [ ] Setelah online: hitungan tertunda turun ke 0; cek `curl localhost:8787/__dev/stats`: `transactions` bertambah tepat sebanyak penjualan (tanpa ganda).
- [ ] Tutup shift saat offline lalu online: selisih server sama dengan lokal.

## 10. Kesesuaian visual

- [ ] Bandingkan tiap layar dengan berkas desain (warna aksen `#0B6E4F`, target sentuh 44 px, tombol bayar 56 px, keranjang 392 px, navigasi 88 px). Tangkapan layar belum tersedia, jadi pemeriksaan ini manual.
