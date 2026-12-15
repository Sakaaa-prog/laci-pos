# Uji malam ini (daftar periksa jam 21.00)

Isi kolom **Lulus/Gagal** dengan ✔ atau ✘ dan tulis temuan di kolom **Catatan**. Rujukan teks dan tampilan: `docs/design/Main.dc.html` dan `Owner.dc.html`. Rincian tambahan ada di `docs/UJI-MANUAL.md`.

> **Ringan:** jangan memutar film atau video, dan tutup tab Chrome yang tidak perlu selama uji. Laptop pernah membeku bila banyak proses berat berjalan bersamaan. Jangan jalankan `pnpm e2e` atau `pnpm check` selama uji ini.

## 0. Persiapan dari nol

Dari folder proyek, di dua terminal. Server **tidak dibuka ke jaringan atau internet**.

```
cd /home/saka/laci-pos
pnpm install
```

Terminal 1 (API dengan basis data di memori dan data contoh "Kedai Pelita"; data hilang saat dihentikan):

```
pnpm dev:api:mem
```

Terminal 2 (web). Untuk uji biasa:

```
pnpm dev:web
```

Untuk uji notifikasi push (butuh service worker, jadi harus build, bukan `dev:web`), ganti terminal 2 dengan:

```
pnpm --filter @laci/web build
pnpm --filter @laci/web exec vite preview --port 5173 --strictPort
```

Cek server hidup: `curl -s localhost:8787/health`.

Buat tautan aktivasi (sekali pakai; membuat tautan laci baru mencabut tablet laci sebelumnya). Salin nilai `token`:

```
curl -s -X POST "localhost:8787/__dev/link?kind=register"   # tablet kasir
curl -s -X POST "localhost:8787/__dev/link?kind=owner"      # HP pemilik
```

| Perangkat | Alamat | Jendela |
| --- | --- | --- |
| Tablet kasir | `http://localhost:5173/aktivasi?t=<token register>` | Chrome, lebar ≥ 768 px (DevTools: iPad atau 1180×780) |
| HP pemilik | `http://127.0.0.1:5173/aktivasi?t=<token owner>` | Chrome, lebar 390 px (DevTools: mode perangkat 390×844), atau HP asli lewat kabel USB (bagian 14) |

Tablet dan HP harus memakai alamat berbeda (`localhost` dan `127.0.0.1`) karena data perangkat disimpan per alamat.

Akun contoh:

| Pengguna | Peran | PIN | Jadwal |
| --- | --- | --- | --- |
| Dimas Pratama | Kasir | 1111 | Pagi 07:00–15:00 |
| Rina Lestari | Kasir | 2222 | Siang 15:00–23:00 |
| Hendra Wijaya | Pemilik | 9999 | Akses penuh |

Mengulang dari nol: hentikan (Ctrl+C) dan jalankan ulang `pnpm dev:api:mem`, hapus data situs kedua alamat (DevTools → Application → Clear site data), lalu aktifkan ulang. Membuka kunci PIN cepat: `curl -s -X POST localhost:8787/__dev/unlock`. Hitung transaksi di server: `curl -s localhost:8787/__dev/stats`.

## 1. Login kasir dan pemilik

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 1.1 | Buka tablet, layar masuk | Tiga kartu pengguna dengan peran, jadwal, chip status; tombol angka mati sebelum memilih pengguna | | |
| 1.2 | Pilih Dimas, ketik 0000 | "PIN tidak sesuai. Silakan coba kembali." | | |
| 1.3 | Dimas, 1111 | Toast "Selamat bertugas, Dimas."; bilah atas "Kasir: Dimas Pratama · Shift belum dibuka"; menu Jual, Riwayat, Shift | | |
| 1.4 | Keluar, pilih Hendra, 9999 (tablet, online) | Masuk; menu Riwayat, Shift, Ringkasan, Menu, Pengguna, Audit; tanpa menu Jual | | |
| 1.5 | Persempit jendela di bawah 768 px sebagai kasir | Hanya kalimat "Gunakan tablet atau layar yang lebih lebar untuk kasir." | | |
| 1.6 | HP pemilik (390 px), Hendra 9999 | Masuk ke "Ringkasan bisnis" | | |

## 2. Buka shift

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 2.1 | Masuk Dimas, layar Jual sebelum shift | Tombol bayar terkunci "Buka shift terlebih dahulu" | | |
| 2.2 | Shift → modal 200000 → Buka shift | Toast "Shift dibuka. Selamat bertugas."; bilah atas "Shift Pagi sejak HH:MM" | | |

## 3. Jual dengan diskon persen

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 3.1 | Ketuk 2× Es Teh Manis, satu Kopi Susu (pilih Besar, Shot tambahan) | Keranjang benar; harga modifier masuk ke total | | |
| 3.2 | Isi kolom Diskon 10 | Baris "Diskon 10%" dan total berkurang 10% (dibulatkan rupiah bulat) | | |
| 3.3 | Hapus satu baris | Muncul "Urungkan" ±4,5 detik; Urungkan mengembalikan baris | | |
| 3.4 | Tahan pesanan lalu panggil dari Antrean | Keranjang kembali utuh | | |

## 4. Bayar: tunai, QRIS, debit, transfer

Buat satu penjualan untuk tiap metode (pakai Bayar).

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 4.1 | Tunai: Bayar → "Uang pas" → Terima tunai | "Pembayaran berhasil", nomor `#n`, Total dibayar | | |
| 4.2 | Tunai dengan uang lebih (pilih 50rb/100rb) | Kembalian benar | | |
| 4.3 | QRIS (statis): gambar QRIS gerai tampil; periksa dana lalu tekan tombol konfirmasi | Berhasil; kasir pengonfirmasi tercatat (rincian di bagian 15) | | |
| 4.4 | Debit: tombol konfirmasi mati sampai referensi diisi | Setelah isi referensi, berhasil; referensi tampil di struk | | |
| 4.5 | Transfer: teks rekening, referensi diisi | Berhasil; referensi tampil di Riwayat | | |

## 5. Struk dan WhatsApp

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 5.1 | Di layar sukses, "Kirim ke WhatsApp" | Tab `wa.me` berisi teks struk; toast "Tautan struk digital disiapkan untuk dikirim." | | |
| 5.2 | "Cetak struk" tanpa printer | Chrome meminta perangkat Bluetooth; batal menampilkan toast gagal cetak lalu membuka dialog cetak peramban (bagian 19); transaksi tetap tersimpan | | |
| 5.3 | Riwayat → ikon struk | Dialog "Struk transaksi": nama usaha, `#n`, waktu, Kasir, baris `qty x harga`, TOTAL, metode, "Terima kasih" | | |

## 6. Offline lalu sinkron

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 6.1 | DevTools → Network → Offline | Pil jaringan "Offline" dalam ±8 detik | | |
| 6.2 | Jual tunai, debit, dan transfer | Layar sukses "Tersimpan di perangkat. Akan disinkronkan saat koneksi tersedia."; pil "Offline · n tertunda" | | |
| 6.3 | Coba QRIS saat offline | QRIS statis tetap bisa dipakai offline (gambar tersimpan di tablet); transaksi tertunda ikut terkirim saat online | | |
| 6.4 | Muat ulang halaman saat offline | Aplikasi terbuka; antrean tertunda tidak hilang; login kasir tetap bisa | | |
| 6.5 | Kembali Online | Pil "Online"; tertunda turun ke 0 | | |
| 6.6 | `curl -s localhost:8787/__dev/stats` | `transactions` bertambah tepat sebanyak penjualan (tanpa ganda) | | |

## 7. Void dari kasir, persetujuan di HP pemilik

Buat dua penjualan tunai baru (A: satu produk, B: beberapa produk).

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 7.1 | Tablet, Dimas: Riwayat → ikon void pada A, pilih alasan, PIN 1111 | "Permintaan telah dikirim" → Mengerti; baris "Void menunggu persetujuan" | | |
| 7.2 | Sama untuk B dengan alasan ketik sendiri ±100 karakter | Teks panjang turun baris, tidak ada geseran ke samping | | |
| 7.3 | HP pemilik, Hendra 9999 | "Void menunggu persetujuan" berlencana 2; kartu memuat "#n · Kedai Pelita", total, kasir, item, alasan | | |
| 7.4 | Setujui kartu pertama, PIN 0000 | "PIN salah. Sisa percobaan 4." | | |
| 7.5 | PIN 9999 | Toast "Void #n disetujui."; total dicoret; lencana turun jadi 1 | | |
| 7.6 | Tolak kartu kedua, PIN 9999 | Toast "Permintaan void #n ditolak. Transaksi tetap aktif." | | |
| 7.7 | Tablet: Riwayat | A berstatus Void (struk dengan banner *** VOID ***); B aktif lagi | | |
| 7.8 | PIN salah 5 kali pada lembar PIN HP | Teks "Terlalu banyak percobaan. Coba lagi dalam 05:00." turun tiap detik; tombol angka redup | | |
| 7.9 | Tutup lembar, buka lagi; muat ulang HP lalu masuk 9999 | Hitung mundur lanjut dari sisa waktu server; layar masuk menolak dengan sisa waktu | | |
| 7.10 | `curl -s -X POST localhost:8787/__dev/unlock` | Kunci terbuka; 9999 berhasil | | |
| 7.11 | HP offline (DevTools → Offline): ketuk Setujui | Toast "Masuk sebagai pemilik memerlukan koneksi internet."; lembar PIN tidak terbuka | | |
| 7.12 | Buka lembar PIN online, ketik 3 digit, matikan jaringan, digit ke-4 | Lembar tertutup, toast yang sama, keputusan tidak terjadi | | |

## 8. Kelola menu dengan foto

Sebagai Hendra di tablet, menu **Menu**.

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 8.1 | "Tambah menu": nama "Roti Bakar", kategori, harga 22000 | Formulir menu tampil dengan petunjuk "JPG atau PNG, maksimal 2 MB. Foto persegi paling pas." | | |
| 8.2 | Pilih foto JPG kecil, simpan | Toast "Menu disimpan."; foto tampil di daftar | | |
| 8.3 | Coba berkas bukan JPG/PNG atau lebih dari 2 MB | Ditolak dengan pesan, tidak tersimpan | | |
| 8.4 | Ubah harga, matikan "Tampil di layar Jual" | Perubahan tersimpan; menu hilang dari Jual setelah sinkron (≤15 detik) | | |
| 8.5 | Offline lalu simpan | Pesan tidak bisa menyimpan karena offline; tidak ada yang berubah | | |
| 8.6 | Audit | Perubahan menu tercatat | | |

## 9. Kelola pengguna

Sebagai Hendra, menu **Pengguna** (rincian lengkap di `docs/UJI-MANUAL.md`, bagian "Uji layar Pengguna").

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 9.1 | Tambah pengguna "Sari Dewi", jadwal Pagi, PIN 2468 dua kali | Toast "Pengguna disimpan."; baris Sari Dewi (Kasir, Aktif) | | |
| 9.2 | PIN 1234, 4321, 7777, atau 3 digit | Ditolak dengan teks galat | | |
| 9.3 | Ubah jadwal ke Siang | Audit memuat perubahan jadwal | | |
| 9.4 | Ubah → Atur ulang PIN | PIN lama gagal, baru berhasil; audit tanpa angka PIN | | |
| 9.5 | Boleh masuk → Tidak | Baris "Nonaktif"; kartu hilang dari layar masuk | | |
| 9.6 | Nonaktifkan kasir yang shiftnya berjalan | Ditolak: "Tutup shift … terlebih dahulu sebelum menonaktifkan." | | |
| 9.7 | Kunci Rina (PIN salah 5×) lalu sebagai Hendra "Buka kunci" | Toast "PIN Rina Lestari dibuka. Silakan masuk kembali."; Rina bisa masuk | | |

## 10. Ringkasan harian dan bulanan

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 10.1 | Tablet, Hendra → Ringkasan | Omzet, Jumlah transaksi, Rata-rata cocok hitungan tangan; void tidak dihitung | | |
| 10.2 | Omzet per jam, Produk terlaris, Metode pembayaran | Sesuai penjualan; jam berjalan lebih tua | | |
| 10.3 | Kartu "Omzet bulanan" | Total bulan ini sama dengan jumlah penjualan non-void | | |
| 10.4 | HP pemilik: "Hari ini" dan "7 hari", ketuk "Per gerai" | Angka sama dengan tablet; teks laci benar | | |

## 11. Log audit

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 11.1 | Menu Audit | "Log audit"; baris login, shift, kas, void (ajuan, setujui, tolak), pengguna, menu; terbaru di atas | | |
| 11.2 | Cari angka PIN di seluruh log | Tidak ada PIN yang tampil | | |

## 12. Tutup shift

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 12.1 | Dimas → Shift: kas masuk dan kas keluar dengan keterangan | Log kas bertambah; saldo = modal + tunai + kas masuk − kas keluar | | |
| 12.2 | Tutup shift, isi kas fisik sama dengan saldo | "Sesuai. Tidak ada selisih kas." | | |
| 12.3 | (Ulangi di shift lain) kas fisik kurang atau lebih | "Selisih kurang/lebih Rp… dari saldo seharusnya" | | |
| 12.4 | Setelah tutup | Kasir keluar otomatis; layar masuk "Laporan telah dikirim ke pemilik." | | |
| 12.5 | Hendra → Shift | "Daftar shift hari ini" berstatus Ditutup dengan selisih benar | | |

## 13. Cek akhir tanpa ganda

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 13.1 | `curl -s localhost:8787/__dev/stats` | Jumlah transaksi sama dengan jumlah penjualan yang Anda buat | | |

## 14. Notifikasi push lewat kabel USB

Server tetap tidak dibuka ke internet. Pasang adb dan aktifkan USB debugging sekali saja (`docs/UJI-MANUAL.md`, "Uji notifikasi push"). Gunakan build + `vite preview` (bagian 0), bukan `dev:web`.

```
adb devices                     # harus ada satu baris berakhiran "device"
adb reverse tcp:5173 tcp:5173
curl -s -X POST "localhost:8787/__dev/link?kind=owner"
```

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal | Catatan |
| --- | --- | --- | --- | --- |
| 14.1 | HP Chrome: `http://localhost:5173/aktivasi?t=<token owner>`, masuk 9999 | Baris "Aktifkan pemberitahuan void" dengan tombol Aktifkan | | |
| 14.2 | Aktifkan → Izinkan | Baris hilang | | |
| 14.3 | Laptop, Dimas: ajukan void | HP menerima "Void baru menunggu persetujuan" / "Kedai Pelita: 1 permintaan menunggu." tanpa nominal, nama, atau alasan | | |
| 14.4 | Ketuk notifikasi | Aplikasi terbuka; masuk 9999; kartu void tampil | | |
| 14.5 | Dua void berturut-turut (<10 detik) | Hanya satu notifikasi | | |
| 14.6 | Keluar di HP, ajukan void | Tidak ada notifikasi | | |
| 14.7 | Izin diblokir di pengaturan situs | "Pemberitahuan diblokir. Aktifkan lewat pengaturan situs di peramban." tanpa tombol | | |

Selesai: `adb reverse --remove-all`, lalu Ctrl+C di kedua terminal.

## Temuan lain

Tulis temuan di luar daftar di bawah ini (layar, teks, kecepatan, dan sebagainya).

| Temuan | Layar | Keparahan |
| --- | --- | --- |
| | | |

## Cara memakai bagian 15 sampai 21

Tiap butir punya kotak centang (☐ jadi ☑ bila lulus, ☒ bila gagal), lalu tulis temuan di kolom **Temuan**. Bagian ini mencakup fitur terbaru: Pengaturan, rekening, QRIS statis, pemulihan PIN, hapus menu, perangkat pemilik landscape, penjualan yatim, cetak struk lewat peramban, dan ekspor/hapus data. Persiapan sama seperti bagian 0.

## 15. Pengaturan gerai dan struk

| # | Langkah | Hasil yang diharapkan | ✔ | Temuan |
| --- | --- | --- | --- | --- |
| 15.1 | Hendra (pemilik, tablet, online) → Pengaturan | Kartu "Identitas gerai dan struk", rekening, "QRIS statis", lebar kertas, "Keamanan akun pemilik"; tombol "Simpan pengaturan" dan "Batalkan perubahan" | ☐ | |
| 15.2 | Kosongkan Nama gerai, Simpan | Galat sesuai desain; tidak tersimpan | ☐ | |
| 15.3 | Isi nama, telepon, alamat, teks penutup, pilih 80 mm, Simpan | Tersimpan; Audit "Pengaturan gerai diubah: …" tanpa nomor rekening utuh | ☐ | |
| 15.4 | Ubah lalu "Batalkan perubahan" | Isian kembali ke nilai tersimpan | ☐ | |
| 15.5 | Matikan jaringan, Simpan | Galat simpan jaringan; tidak ada yang berubah | ☐ | |
| 15.6 | Kasir: Riwayat → ikon struk | Nama, alamat, telepon, penutup dari Pengaturan; bagian kosong tidak tampil | ☐ | |

## 16. Rekening dan QRIS statis (online dan offline)

| # | Langkah | Hasil yang diharapkan | ✔ | Temuan |
| --- | --- | --- | --- | --- |
| 16.1 | Pengaturan: isi Bank, Nomor rekening (angka 5 sampai 20 digit), Atas nama; unggah QRIS PNG; Simpan | Tersimpan; rekening dimasker di Audit (••••1234) | ☐ | |
| 16.2 | Unggah berkas bukan JPG/PNG, lalu berkas > 2 MB | "Foto harus berformat JPG atau PNG." / galat ukuran; tidak tersimpan | ☐ | |
| 16.3 | Tablet kasir (tunggu sinkron ≤15 dtk), bayar Transfer | Rekening tampil; "Salin nomor" memberi toast; konfirmasi "setelah dana tercatat pada mutasi rekening" | ☐ | |
| 16.4 | Bayar QRIS (online) | Gambar QRIS gerai tampil dengan petunjuk periksa dana; konfirmasi menyelesaikan transaksi | ☐ | |
| 16.5 | Matikan jaringan; bayar QRIS dan Transfer | Keduanya tetap tampil dan jalan; pil "Offline · n tertunda"; struk dan Riwayat benar | ☐ | |
| 16.6 | Nyalakan jaringan | Terkirim; satu toast "N transaksi berhasil disinkronkan ke server." tidak berulang | ☐ | |
| 16.7 | Riwayat/Audit | Kasir pengonfirmasi QRIS tercatat | ☐ | |
| 16.8 | Hapus QRIS di Pengaturan lalu bayar QRIS di kasir | "QRIS belum diatur. Minta pemilik mengunggah kode QRIS di layar Pengaturan, atau gunakan metode lain." | ☐ | |
| 16.9 | Kosongkan rekening lalu bayar Transfer | "Rekening belum diatur. Minta pemilik mengisinya di layar Pengaturan." | ☐ | |

## 17. Pemulihan PIN pemilik dan kunci 15 menit

Gunakan pelanggan uji: `pnpm admin tenant:create --name "Kedai Uji" --owner-name "Pemilik Uji"` (di server dev, lihat RUNBOOK); catat PIN awal dan kode pemulihan.

| # | Langkah | Hasil yang diharapkan | ✔ | Temuan |
| --- | --- | --- | --- | --- |
| 17.1 | Pemilik → Pengaturan → "Buat kode pemulihan" | Kode `XXXX-XXXX-XXXX` tampil sekali, "Salin kode", "Saya sudah menyimpan kode" | ☐ | |
| 17.2 | Audit | Hanya "Kode pemulihan PIN pemilik dibuat"; kode tidak tampil di mana pun | ☐ | |
| 17.3 | Keluar → "Lupa PIN pemilik?" → kode benar + PIN baru dua kali → "Pulihkan akses" | Masuk dengan PIN baru; PIN lama gagal; kode lama tidak berlaku | ☐ | |
| 17.4 | PIN lemah (1234, 1111) saat memulihkan | Ditolak dengan teks galat | ☐ | |
| 17.5 | Kode salah 5 kali | Sisa percobaan turun 4, 3, 2, 1; lalu kunci 15 menit dengan hitung mundur | ☐ | |
| 17.6 | Muat ulang halaman saat terkunci; coba kode benar | Hitung mundur lanjut dari server; kode benar pun ditolak selama kunci | ☐ | |
| 17.7 | Ambil perangkat kasir lain: memicu kunci? | Kunci berlaku per gerai (diterima: bisa dipicu pemegang perangkat sah, pemilik tetap bisa masuk dengan PIN) | ☐ | |
| 17.8 | `pnpm admin owner:reset-pin --tenant T` tanpa `--konfirmasi-verifikasi` | Ditolak. Dengan flag: PIN baru tampil sekali; Audit "PIN pemilik diatur ulang oleh penyedia"; semua sesi pemilik dicabut | ☐ | |
| 17.9 | `pnpm admin tenant:suspend --tenant T`, lalu coba masuk | Perangkat ditolak; setelah `tenant:activate` pulih | ☐ | |

## 18. Hapus menu, perangkat pemilik landscape, penjualan yatim

| # | Langkah | Hasil yang diharapkan | ✔ | Temuan |
| --- | --- | --- | --- | --- |
| 18.1 | Menu → Ubah salah satu menu → "Hapus menu" (merah) | Dialog "Hapus menu?" dengan teks riwayat tidak berubah, "Batal" dan "Ya, hapus" | ☐ | |
| 18.2 | "Ya, hapus" | Toast "Menu dihapus."; hilang dari daftar dan dari Jual setelah sinkron; transaksi lama dengan menu itu tetap utuh di Riwayat | ☐ | |
| 18.3 | Audit | "Menu dihapus: {nama}, {harga}, kategori …" | ☐ | |
| 18.4 | Matikan jaringan, coba hapus menu | "Menu belum terhapus. Pastikan perangkat online, lalu coba lagi." | ☐ | |
| 18.5 | HP pemilik, jendela 844×390 (landscape), Hendra 9999 | Menu samping dapat digulir; "Beranda" paling atas dan layar awal; Riwayat, Ringkasan, Menu, Pengguna, Pengaturan, Audit terisi data gerai | ☐ | |
| 18.6 | Beranda: kartu "Void menunggu persetujuan" | Setujui/Tolak bekerja dengan PIN; void yang disetujui langsung hilang dari kartu | ☐ | |
| 18.7 | Putar ke portrait (390 px) | Satu layar Owner seperti semula | ☐ | |
| 18.8 | Penjualan yatim: tablet offline, buka shift, jual satu; DevTools → Application → IndexedDB → `outbox` → hapus baris `shift.open`; nyalakan jaringan | Penjualan tetap masuk (tidak ditolak) dan masuk Riwayat/Ringkasan | ☐ | |
| 18.9 | Audit (pemilik) | Baris "Penjualan #n (Rp…) diterima tanpa shift yang dikenal, perlu ditinjau" | ☐ | |
| 18.10 | Sebuah shift sudah ditutup; kirim penjualan lama untuk shift itu (sama seperti 18.8 setelah tutup shift) | Diterima; Audit "…diterima setelah shiftnya ditutup, perlu ditinjau" | ☐ | |

## 19. Cetak struk lewat peramban (printer non-BLE)

Di Chrome desktop tanpa printer Bluetooth BLE (atau tablet dengan printer Bluetooth Classic yang dipasangkan di sistem).

| # | Langkah | Hasil yang diharapkan | ✔ | Temuan |
| --- | --- | --- | --- | --- |
| 19.1 | Layar sukses → "Cetak struk" → batalkan dialog pilih Bluetooth | Toast "Struk belum tercetak. Periksa sambungan printer Bluetooth, lalu coba lagi." lalu dialog cetak Chrome terbuka | ☐ | |
| 19.2 | Pratinjau cetak (Simpan sebagai PDF) lebar 58 mm | Hanya struk (tanpa header/footer Chrome, tanpa layar kasir); font monospasi; isi sama dengan struk desain; 32 kolom muat tanpa terpotong | ☐ | |
| 19.3 | Pengaturan lebar 80 mm, ulangi | Kertas 80 mm, 48 kolom muat; garis putus selebar kertas | ☐ | |
| 19.4 | Menu bernama sangat panjang; alamat panjang | Baris turun per kata; kata terpanjang dipotong rapi; harga tetap rata kanan | ☐ | |
| 19.5 | Alamat, telepon, penutup dikosongkan di Pengaturan | Baris itu tidak tercetak | ☐ | |
| 19.6 | Struk void dari Riwayat | "*** VOID ***" tebal di tengah | ☐ | |
| 19.7 | Setelah dialog ditutup | Layar kasir normal; tidak ada sisa elemen cetak | ☐ | |
| 19.8 | Tablet + printer Bluetooth Classic sungguhan (butuh perangkat) | Tercetak lewat dialog cetak sistem; catat jenis printer dan apakah perlu aplikasi cetak tambahan | ☐ | |

## 20. Ketahanan: buka shift tertunda, penyimpanan penuh, perangkat dicabut

| # | Langkah | Hasil yang diharapkan | ✔ | Temuan |
| --- | --- | --- | --- | --- |
| 20.1 | Jual beberapa transaksi offline, `pnpm admin device:revoke --device D`, nyalakan jaringan | Kiriman ditolak (401); transaksi tetap di tablet (pil "tertunda" tidak hilang) | ☐ | |
| 20.2 | `device:link` untuk laci yang sama, aktifkan di tablet yang sama | Transaksi tertunda terkirim tanpa ganda (`__dev/stats`) | ☐ | |
| 20.3 | (Opsional) DevTools → Application → Storage: batasi kuota lalu jual | Toast "Penyimpanan perangkat penuh. Penjualan belum tersimpan. Kosongkan ruang di tablet, lalu coba lagi."; keranjang tetap | ☐ | |

## 21. Ekspor dan hapus data pelanggan (CLI)

Gunakan pelanggan uji (bukan data nyata). Perintah dijalankan di mesin yang punya `DATABASE_URL`.

| # | Langkah | Hasil yang diharapkan | ✔ | Temuan |
| --- | --- | --- | --- | --- |
| 21.1 | `pnpm admin tenant:export --tenant T --out ./ekspor/uji` | Folder berisi `transaksi.csv`, `transaksi.json`, `shift.csv`, `menu.csv`, `pengguna.csv`, `audit.csv`, `manifest.json`; jumlah baris di layar cocok dengan aplikasi | ☐ | |
| 21.2 | Buka `pengguna.csv` dan cari "pin" | Tidak ada hash PIN atau PIN | ☐ | |
| 21.3 | Jalankan ekspor lagi ke folder yang sama | Ditolak (folder tidak kosong) | ☐ | |
| 21.4 | `tenant:delete-data --tenant T` tanpa bendera, lalu dengan nama salah | Ditolak keduanya; data utuh | ☐ | |
| 21.5 | `tenant:delete-data --tenant T --konfirmasi-nama-tenant "NAMA PERSIS" --ya-hapus-permanen` | Data terhapus; daftar baris dihapus tampil; `tenant:list` tidak memuatnya; perangkatnya ditolak | ☐ | |
| 21.6 | `psql "$DATABASE_URL" -c "SELECT at, action, tenant_name FROM provider_audit"` | Baris `tenant_export` dan `tenant_delete_data` ada | ☐ | |
| 21.7 | Pastikan tidak ada PIN, kode pemulihan, atau token di log server, Audit, dan layar | Tidak ada | ☐ | |
