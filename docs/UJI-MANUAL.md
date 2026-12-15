# Daftar periksa uji manual

Acuan: `docs/design/Main.dc.html` dan `Owner.dc.html`. Bila tampilan atau teks berbeda dari desain, catat sebagai temuan.

## Demo cepat (data tersimpan)

`pnpm demo` menyalakan API demo dan PWA (build) sekaligus, lalu mencetak tautan aktivasi kasir dan pemilik. Data disimpan di `.data/demo` (tidak ikut git) dan berisi riwayat 7 hari: ±200 penjualan dengan semua metode bayar, shift tertutup dengan selisih kecil, kas keluar, serta 5 void (2 disetujui, 1 ditolak, 2 menunggu di HP pemilik), jadi ringkasan pemilik langsung terisi. Data tahan restart; riwayat dihitung relatif terhadap hari pembuatan, jadi setelah beberapa hari jalankan `pnpm demo:reset` lalu `pnpm demo` untuk menyegarkannya. Tidak ada shift terbuka: demo dimulai dengan membuka shift. Setelah mengubah kode web, jalankan `pnpm demo -- --build` (atau hapus `apps/web/dist`) agar PWA dibangun ulang.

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
- [ ] "Perlu tindak lanjut": muncul kartu merah bila ada selisih kas kurang hari ini (void menunggu kini punya bagian sendiri; lihat "Uji HP pemilik (irisan 22)").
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

## Uji HP pemilik (irisan 22)

Mencakup kartu "Void menunggu persetujuan", lembar "Masukkan PIN pemilik", penguncian PIN, dan perilaku offline. Jangan jalankan uji otomatis (`pnpm e2e`) bersamaan agar port dan data tidak bentrok.

### A. Menjalankan dari nol

Prasyarat: Node 22 dan pnpm (`corepack enable`), Chrome. Dari folder proyek (`/home/saka/laci-pos`):

```
pnpm install
pnpm dev:api:mem     # terminal 1: API di http://localhost:8787 (data contoh "Kedai Pelita" di memori)
pnpm dev:web         # terminal 2: PWA di http://localhost:5173 (meneruskan /auth, /void, /reports, /sync ke API)
```

Cek: `curl -s localhost:8787/health` menjawab OK.

Port lain bila bentrok: `PORT=8801 pnpm dev:api:mem` dan `API_PORT=8801 pnpm dev:web -- --port 5801`; ganti 8787 dan 5173 pada langkah di bawah.

### B. Dua perangkat, dua alamat

Tablet dan HP **tidak boleh** memakai alamat yang sama: data perangkat (IndexedDB) tersimpan per alamat, sehingga satu alamat saja akan menimpa aktivasi yang lain. Pakai alamat berbeda yang sama-sama menuju server yang sama:

| Perangkat | Alamat | Jendela |
| --- | --- | --- |
| Tablet kasir | `http://localhost:5173` | Chrome, lebar ≥ 768 px (DevTools: iPad atau 1180×780) |
| HP pemilik | `http://127.0.0.1:5173` | Chrome, lebar 390 px (DevTools: mode perangkat, 390×844) |

Buat tautan aktivasi (sekali pakai; membuat tautan laci baru mencabut tablet laci sebelumnya):

```
curl -s -X POST "localhost:8787/__dev/link?kind=register"   # salin nilai "token" untuk tablet
curl -s -X POST "localhost:8787/__dev/link?kind=owner"      # salin nilai "token" untuk HP pemilik
```

- Tablet: buka `http://localhost:5173/aktivasi?t=<token register>`; setelah dialihkan ke `/`, layar masuk tampil.
- HP pemilik: buka `http://127.0.0.1:5173/aktivasi?t=<token owner>`.

### C. Akun contoh

| Pengguna | Peran | PIN | Dipakai di |
| --- | --- | --- | --- |
| Dimas Pratama | Kasir | 1111 | Tablet (jadwal Pagi 07:00–15:00; di luar jam itu login tetap berhasil dan tercatat "Login di luar jadwal") |
| Rina Lestari | Kasir | 2222 | Tablet (jadwal Siang 15:00–23:00) |
| Hendra Wijaya | Pemilik | 9999 | HP pemilik (juga bisa di tablet, hanya online) |

Pemilik dan manajer diverifikasi server; kasir diverifikasi di perangkat. Mengulang dari nol: hentikan dan jalankan ulang `pnpm dev:api:mem`, lalu hapus data situs kedua alamat (DevTools → Application → Clear site data) dan aktifkan ulang. Membuka kunci PIN tanpa mengulang: `curl -s -X POST localhost:8787/__dev/unlock`.

### D. Void dari pengajuan sampai persetujuan

1. **Tablet, Dimas (1111):** Buka shift (modal 200.000). Di Jual buat dua penjualan tunai: (a) satu Es Teh Manis; (b) beberapa produk berbeda (agar daftar item panjang). Keduanya "Uang pas" lalu "Terima tunai".
2. **Tablet, Riwayat:** pada tiap penjualan ketuk ikon void, pilih alasan. Untuk (b) ketik alasan panjang di "Atau ketik alasan lain" (±100 karakter). Masukkan PIN 1111, lalu "Enter" dan "Mengerti". Pil jaringan harus "Online" dan tertunda 0 agar permintaan sampai ke server.
3. **HP pemilik, Hendra (9999):** masuk. Setelah masuk, di "Void menunggu persetujuan" periksa:
   - [ ] Lencana berisi 2 (merah).
   - [ ] Tiap kartu: "#n · Kedai Pelita", total Rp, "jam · Kasir Dimas Pratama · Tunai", daftar item ("2× …, 1× …"), "Alasan: …".
   - [ ] Item dan alasan panjang turun baris; tidak ada geseran ke samping.
   - [ ] Pil di kanan atas "Online" (hijau).
   - [ ] Bagian "Perlu tindak lanjut" tidak memuat void.
   - Kartu baru yang diajukan setelah masuk muncul paling lambat 60 detik, atau muat ulang halaman lalu masuk lagi.
4. **Setujui dengan PIN salah dulu:** ketuk Setujui pada kartu pertama.
   - [ ] Lembar muncul dari bawah: "Masukkan PIN pemilik" dan "Setujui void #n (Rp…) di Kedai Pelita."
   - [ ] Ketik 0000: titik kembali kosong, "PIN salah. Sisa percobaan 4."
   - [ ] Ketik 9999: lembar tertutup, toast "Void #n disetujui.", kartu menampilkan total dicoret dan "Void disetujui · jam"; tombol hilang; lencana turun menjadi 1.
5. **Tolak:** ketuk Tolak pada kartu kedua, masukkan 9999.
   - [ ] Toast "Permintaan void #n ditolak. Transaksi tetap aktif."
   - [ ] Kartu menampilkan "Ditolak · jam · transaksi tetap aktif"; lencana 0 (abu-abu).
   - Tombol "Batal" dan ketukan di area gelap menutup lembar tanpa keputusan.
6. **Muat ulang HP lalu masuk lagi (9999):** kedua kartu tetap tampil dengan status yang sama (keputusan tersimpan di server, tampil 24 jam).
7. **Kembali ke tablet:** buka Riwayat; (a) berstatus Void (struk dengan banner *** VOID ***), (b) aktif kembali dan tombol void bisa dipakai lagi. Sebagai Hendra di tablet, bagian Audit memuat "Menyetujui void" dan "Menolak void".

### E. PIN salah 5 kali (penguncian dari server)

Ajukan satu void baru lebih dulu bila semua kartu sudah diputuskan (ulangi langkah D.1–D.2).
1. HP pemilik: ketuk Setujui, masukkan 0000 lima kali berturut-turut. Tunggu jawaban "PIN salah. Sisa percobaan …" tiap percobaan (4, 3, 2, 1).
2. Pada percobaan ke-5:
   - [ ] Teks merah menjadi "Terlalu banyak percobaan. Coba lagi dalam 05:00." (atau 04:59), turun tiap detik (04:58, 04:57, …).
   - [ ] Semua tombol angka, Hapus, dan Kosongkan redup dan tidak bisa diketuk; titik PIN tetap kosong.
3. Tutup lembar (Batal), lalu ketuk Setujui lagi: hitung mundur masih berjalan dan lanjut dari sisa waktu, bukan mulai ulang.
4. Hitung mundur dari server: muat ulang HP, masuk sebagai Hendra dengan 9999. Layar masuk menolak dengan "Terlalu banyak percobaan. Coba lagi dalam MM:SS." sesuai sisa waktu server (bukan 05:00 baru). Hal yang sama berlaku di tablet (lintas perangkat).
5. Pemulihan otomatis: tunggu hitungan mencapai 00:00 (atau jalankan `curl -s -X POST localhost:8787/__dev/unlock` lalu muat ulang). Teks hilang, tombol aktif lagi, PIN 9999 berhasil.
6. Layar masuk tablet (Rina atau Dimas): 5 PIN salah mengunci dengan teks dan tombol yang sama (kunci kasir lokal, 05:00); pulih otomatis saat nol.

Jangan lupa membuka kunci (`__dev/unlock`) sebelum uji lain dengan Hendra.

### F. Uji offline di HP pemilik

1. HP pemilik sudah masuk dengan kartu void yang masih menunggu (ajukan satu lagi bila perlu).
2. DevTools → Network → Offline (atau hentikan `pnpm dev:api:mem`).
   - [ ] Pil berubah menjadi "Offline" (oranye) dalam beberapa detik (paling lama ±8 detik).
   - [ ] Laporan dan kartu terakhir tetap tampil.
3. Ketuk Setujui (lalu Tolak):
   - [ ] Toast "Masuk sebagai pemilik memerlukan koneksi internet."
   - [ ] Lembar PIN tidak terbuka; kartu tidak berubah.
4. Kembali ke Online (matikan Offline atau jalankan lagi API):
   - [ ] Pil kembali "Online".
   - [ ] Setujui kini membuka lembar PIN; keputusan berhasil seperti langkah D.4.
5. Variasi: buka lembar PIN saat online, ketik 3 digit, matikan jaringan, ketik digit ke-4 (9999):
   - [ ] Lembar tertutup dan toast "Masuk sebagai pemilik memerlukan koneksi internet."; keputusan tidak terjadi.
6. Muat ulang saat offline lalu pilih Hendra: layar masuk menampilkan "Masuk sebagai pemilik memerlukan koneksi internet." (token bukti PIN hanya di memori).

Temuan di luar desain atau menyimpang dari daftar ini dicatat sebagai temuan.

## Menjalankan tes secara hemat (irisan 28)

Laptop pernah membeku bila banyak proses berat berjalan bersamaan. Aturan praktis:

- Jangan jalankan e2e, `pnpm check`, dan server dev sekaligus. Satu per satu.
- `pnpm test` kini menjalankan paket berurutan dan membatasi proses uji (maks. 3 per paket); sekitar 20 detik, puncak memori jauh lebih rendah. Batas waktu tes dilonggarkan (hash PIN lambat saat CPU sibuk), jadi kegagalan "timed out" tidak lagi muncul karena beban saja.
- Saat mengerjakan satu fitur, jalankan tes terkait saja:
  - `pnpm --filter @laci/api exec vitest run src/users.test.ts`
  - `pnpm --filter @laci/web exec vitest run src/features/users`
  - `pnpm --filter @laci/shared test`
- E2E satu berkas: `E2E_API_PORT=8801 E2E_WEB_PORT=4801 E2E_DEV_PORT=5801 pnpm e2e --workers=1 pengguna.spec.ts`; semua: tanpa nama berkas (sekitar 1,5 menit).
- Setelah e2e, pastikan tidak ada sisa proses: `ss -ltn | grep -E ':(8801|4801|5801) '` harus kosong.

## Uji layar Pengguna (irisan 24)

Layar "Pengguna" hanya untuk pemilik di tablet (lebar minimal 768 px). Jalankan seperti bagian "A. Menjalankan dari nol" di atas, aktifkan tautan laci (`kind=register`), lalu masuk sebagai Hendra Wijaya (PIN 9999) dan buka menu **Pengguna**.

1. **Tambah pengguna.** "Tambah pengguna", isi nama "Sari Dewi", jadwal Pagi, PIN 2468 dua kali, "Simpan pengguna".
   - [ ] Toast "Pengguna disimpan." dan baris Sari Dewi (Kasir, Pagi 07:00–15:00, Aktif) muncul.
   - [ ] Coba galat: nama kosong, nama sama (huruf besar/kecil berbeda), PIN 3 digit, PIN beda, PIN 1234, 4321, 7777: tiap kali teks galat desain muncul dan tidak ada yang tersimpan.
   - [ ] "Atur sendiri": ketik 0730 menjadi 07:30; jam selesai lebih awal dari mulai ditolak.
   - [ ] Menu **Audit**: "Pengguna ditambah: Sari Dewi (Kasir, Pagi 07:00–15:00)"; PIN tidak tampil di mana pun.
   - [ ] Keluar, masuk sebagai Sari Dewi dengan 2468 berhasil.
2. **Ubah jadwal.** Ubah Sari Dewi ke Siang. Audit: "Pengguna Sari Dewi diubah: jadwal Pagi 07:00–15:00 menjadi Siang 15:00–23:00". Kartu masuk menampilkan jadwal baru.
3. **Atur ulang PIN.** "Ubah" lalu "Atur ulang PIN", isi PIN baru dua kali. Audit mencatat "PIN diatur ulang" tanpa angka. PIN lama gagal, PIN baru berhasil.
4. **Nonaktifkan.** "Boleh masuk" lalu "Tidak". Baris menjadi "Nonaktif", kartu pengguna itu hilang dari layar masuk. Atur kembali "Ya" untuk mengaktifkannya.
5. **Nonaktif saat shift berjalan.** Masuk sebagai Dimas, "Buka shift", keluar (shift tetap berjalan). Sebagai pemilik, baris Dimas bertuliskan "Kasir · Shift berjalan"; menonaktifkannya ditolak dengan "Tutup shift Dimas Pratama terlebih dahulu sebelum menonaktifkan." Tutup shift Dimas, lalu ulangi: berhasil.
6. **Kunci PIN kasir lalu "Buka kunci".** Di layar masuk, pilih Rina dan masukkan PIN salah 5 kali (terkunci 5 menit). Masuk sebagai pemilik: baris Rina "PIN terkunci · MM:SS" dan tombol hijau "Buka kunci". Ketuk: toast "PIN Rina Lestari dibuka. Silakan masuk kembali."; Rina bisa masuk dengan PIN benar. Audit: "PIN Rina Lestari dibuka kuncinya".
   - Kunci kasir bersifat lokal per perangkat: di tablet lain kunci baru terbuka setelah tablet itu menarik data (sekitar 15 detik bila online).
7. **Offline.** Matikan jaringan (DevTools > Network > Offline atau mode pesawat).
   - [ ] "Simpan pengguna" menampilkan "Pengguna belum tersimpan. Pastikan perangkat online, lalu coba lagi." dan tidak ada yang berubah.
   - [ ] "Buka kunci" menampilkan toast "PIN belum dibuka. Pastikan perangkat online, lalu coba lagi."
   - [ ] Kasir yang sudah ada (dan yang baru ditambah saat online) tetap bisa masuk offline.

## Uji notifikasi push (kabel USB, Linux Mint)

Notifikasi sungguhan lewat layanan push Google (FCM). HP membuka aplikasi lewat kabel USB (`adb reverse`), jadi server **tidak dibuka ke jaringan atau internet** dan tidak perlu tunnel. HP tetap perlu internet (Wi-Fi atau data seluler) hanya agar notifikasi dari FCM dapat diterima. Alamat `localhost` dianggap aman oleh Chrome sehingga service worker dan push bisa jalan tanpa HTTPS.

### 1. Memasang adb di laptop (sekali)

```
sudo apt update
sudo apt install -y adb android-sdk-platform-tools-common
sudo usermod -aG plugdev "$USER"     # izin membuka perangkat USB; keluar dari sesi lalu masuk lagi (atau reboot) agar berlaku
adb version                          # harus mencetak versi
```

### 2. Mengaktifkan USB debugging di HP Android (sekali)

1. Pengaturan → Tentang ponsel → ketuk **Nomor build** 7 kali sampai muncul "Anda sekarang pengembang".
2. Pengaturan → Sistem (atau Pengaturan tambahan) → **Opsi pengembang** → aktifkan **Debugging USB**.
3. Sambungkan kabel USB ke laptop (kabel data, bukan kabel isi daya saja). Di HP pilih mode USB "Transfer file" bila ditanya.
4. Di HP muncul "Izinkan debugging USB?": centang "Selalu izinkan dari komputer ini" lalu **Izinkan**.
5. Di laptop: `adb devices`. Harus tampil satu baris berakhiran `device`. Bila `unauthorized`: cabut-colok kabel dan setujui dialog di HP. Bila kosong: `adb kill-server && adb start-server`, coba kabel atau port lain, dan pastikan langkah `usermod` tadi sudah diikuti keluar-masuk sesi.

### 3. Menjalankan server (tanpa `--host`)

Dari folder proyek, di dua terminal. Push butuh service worker, yang hanya ada di build; jangan pakai `pnpm dev:web`.

```
pnpm install
pnpm --filter @laci/web build
```
Terminal 1 (API; kunci VAPID dibuat baru tiap dijalankan):
```
pnpm dev:api:mem
```
Terminal 2 (web; jangan tambahkan `--host`, sehingga hanya laptop sendiri yang bisa membukanya):
```
pnpm --filter @laci/web exec vite preview --port 5173 --strictPort
```
Cek: `curl -s localhost:8787/health` menjawab OK dan `ss -ltn | grep 5173` menunjukkan `127.0.0.1:5173` atau `[::1]:5173` (bukan `0.0.0.0`).

### 4. Menghubungkan HP ke server laptop

```
adb reverse tcp:5173 tcp:5173
adb reverse --list              # harus memuat tcp:5173
```
Perintah ini harus diulang tiap kabel dicabut-colok. Alamat yang dibuka di HP (Chrome): **`http://localhost:5173`** (`localhost` di HP diteruskan ke laptop).

Tautan aktivasi (sekali pakai):
```
curl -s -X POST "localhost:8787/__dev/link?kind=owner"      # salin "token" untuk HP pemilik
curl -s -X POST "localhost:8787/__dev/link?kind=register"   # salin "token" untuk tablet kasir (laptop)
```
- HP pemilik: buka `http://localhost:5173/aktivasi?t=<token owner>` di Chrome HP.
- Tablet kasir: di Chrome laptop buka `http://localhost:5173/aktivasi?t=<token register>` dengan jendela ≥ 768 px.

(`/__dev/*` hanya dapat dipanggil dari terminal laptop; dari HP atau jaringan lain ditolak.)

### 5. Langkah uji

1. **HP, Hendra (PIN 9999):** masuk. Di bawah judul "Ringkasan bisnis" tampil baris "Aktifkan pemberitahuan void" dengan tombol **Aktifkan**.
   - [ ] Ketuk Aktifkan → dialog izin notifikasi Chrome → **Izinkan**. Baris hilang.
2. **Laptop, Dimas (PIN 1111):** buka shift, buat satu penjualan tunai, Riwayat → ikon void → alasan → PIN 1111 → Enter.
   - [ ] HP menerima notifikasi "Void baru menunggu persetujuan" / "Kedai Pelita: 1 permintaan menunggu." dalam beberapa detik, juga saat layar HP terkunci atau Chrome di latar belakang.
   - [ ] Notifikasi tidak memuat nominal, nama kasir, alasan, atau tombol aksi.
3. Ketuk notifikasi:
   - [ ] Chrome terbuka ke aplikasi (layar masuk bila aplikasi baru dibuka; masuk dengan PIN 9999), kartu void tampil, Setujui lewat lembar PIN seperti bagian D.
4. **Anti-banjir:** ajukan dua void berturut-turut dalam < 10 detik dari laptop.
   - [ ] HP hanya menerima satu notifikasi (yang kedua tetap terlihat sebagai kartu); jumlah pada notifikasi berikutnya ikut naik.
5. **Keluar:** di HP keluar (tombol Keluar), lalu ajukan void baru dari laptop.
   - [ ] Tidak ada notifikasi. Masuk lagi sebagai Hendra: pendaftaran notifikasi pulih sendiri (izin sudah ada, tanpa dialog) dan void berikutnya kembali memberi notifikasi.
6. **Izin ditolak:** Chrome HP → ⋮ → Info situs (atau gembok) → Izin → Notifikasi → Blokir, muat ulang, masuk.
   - [ ] Tampil "Pemberitahuan diblokir. Aktifkan lewat pengaturan situs di peramban." tanpa tombol; tidak ada notifikasi.
7. **Server dev dimulai ulang** (kunci VAPID baru, data hilang): aktifkan ulang perangkat; setelah masuk, langganan lama diganti otomatis dan notifikasi tetap bekerja.
8. **Keamanan dasar:** dari HP buka `http://localhost:5173/__dev/stats`:
   - [ ] Tidak menampilkan data API (hanya halaman aplikasi atau galat).

### 6. Selesai

```
adb reverse --remove-all     # lepas penerusan port
```
Hentikan kedua server dengan Ctrl+C di tiap terminal.


## Uji printer fisik (menunggu perangkat)

Belum bisa dilakukan sampai ada printer thermal Bluetooth (58 mm dan, bila ada, 80 mm) dan tablet. Tes otomatis hanya memeriksa byte dan tata letak teks (`apps/web/src/printing/golden.test.ts`, berkas di `golden/`). Siapkan tablet dengan Chrome, printer menyala dan dipasangkan (BLE), kertas terpasang.

1. **Sambungan.** Penjualan tunai → "Cetak struk". Chrome menampilkan daftar perangkat Bluetooth; pilih printer. Hasil: toast "Struk dikirim ke printer Bluetooth." dan label menjadi "Struk dicetak". Catat jenis printer: BLE (didukung) atau Bluetooth Classic/SPP (tidak muncul; butuh cangkang Android, lihat `docs/spikes`).
2. **Cetak ulang** dari Riwayat → ikon struk → "Cetak struk": hasil sama dengan cetak pertama, tanpa meminta memilih printer lagi dalam sesi yang sama.
3. **Lebar 58 mm.** Bandingkan hasil cetak dengan `apps/web/src/printing/golden/sederhana-58.txt`: nama usaha di tengah dan tebal, garis putus 32 tanda "-" tepat selebar kertas (tidak terpotong, tidak turun baris ganda), kolom jumlah rata kanan.
4. **Lebar 80 mm** (bila ada): pilih 80 mm di Pengaturan; aplikasi mencetak 48 kolom (bandingkan `golden/*-80.txt`). Catat apakah teks pas selebar kertas. Lebar 48 kolom (`golden/*-80.txt`) sudah didukung kode (`cols` pada `receiptLines`) tetapi belum ada pengaturan di layar (butuh persetujuan karena menambah pilihan di luar desain).
5. **Nama panjang.** Buat menu bernama sangat panjang (±60 huruf, juga satu kata ±50 huruf tanpa spasi), jual, cetak. Hasil: nama turun baris per kata, kata sangat panjang dipotong di lebar kertas; harga tetap rata kanan (bandingkan `golden/nama-panjang-58.txt`).
6. **Karakter Indonesia dan simbol.** Nama menu "Café Latté", "Es Kopi – Besar", "Keju & Cokelat", tanda kutip. Hasil: huruf beraksen tercetak tanpa aksen (e), tanda hubung panjang menjadi "-", simbol tanpa padanan (mis. ½) menjadi "?"; tidak ada karakter acak (mojibake).
7. **Rupiah.** Total Rp1.234.567 dan Rp12.345.678: titik ribuan benar, rata kanan, tidak terpotong.
8. **Struk void.** Void disetujui lalu cetak ulang dari Riwayat: baris "*** VOID ***" tebal dan di tengah.
9. **Banyak item.** Satu transaksi dengan ±40 baris item: struk keluar utuh tanpa baris hilang, tanpa printer macet; catat waktu cetak. (Tes otomatis memeriksa 1.500 item pada tingkat byte.)
10. **Potong kertas dan umpan.** Setelah "Terima kasih" ada 3 baris umpan lalu potong otomatis; bila printer tanpa pemotong, kertas tetap bisa disobek dan teks terakhir tidak tertahan di dalam printer.
11. **Gagal cetak.** Matikan printer saat cetak: toast "Struk belum tercetak. Periksa sambungan printer Bluetooth, lalu coba lagi."; transaksi tetap tersimpan; label tombol tidak berubah.
12. **Kecepatan.** Catat waktu dari ketukan "Cetak struk" sampai kertas keluar (struk 3 item) dan apakah ada potongan data yang hilang pada struk panjang (paket dikirim 100 byte per tulis).

## Uji pengaturan, pembayaran statis, dan pemulihan PIN (sesi otonom 3)

Persiapan: seperti bagian "Persiapan" di atas. Untuk pelanggan baru gunakan `pnpm admin tenant:create --name "Kedai Uji" --owner-name "Pemilik Uji"` dan catat PIN awal serta kode pemulihan yang dicetak (hanya tampil sekali).

| # | Langkah | Hasil yang diharapkan | Lulus/Gagal |
| --- | --- | --- | --- |
| 1 | Masuk sebagai pemilik, buka Pengaturan | Identitas gerai, Pembayaran (rekening, QRIS), Lebar kertas, kartu "Keamanan akun pemilik" | |
| 2 | Kosongkan nama gerai lalu Simpan | Galat sesuai desain; tidak tersimpan | |
| 3 | Isi nama, alamat, telepon, penutup, bank, nomor rekening, atas nama; unggah QRIS PNG; Simpan | Tersimpan; Audit mencatat perubahan dengan rekening dimasker (••••1234) | |
| 4 | Unggah berkas bukan gambar atau di atas 2 MB | Galat ukuran/format sesuai desain | |
| 5 | Masuk kasir (tablet), tunggu sinkron, bayar Transfer | Rekening tampil, "Salin nomor" menampilkan toast, konfirmasi memerlukan nama pengirim | |
| 6 | Bayar QRIS online | Gambar QRIS gerai tampil; "Dana QRIS telah diterima" menyelesaikan transaksi; Riwayat/Audit mencatat kasir pengonfirmasi | |
| 7 | Matikan jaringan, bayar QRIS dan Transfer | Keduanya tetap tampil dan jalan; pil "Offline · n tertunda"; toast "Mode offline: ..." satu kali | |
| 8 | Nyalakan jaringan | Toast "N transaksi berhasil disinkronkan ke server." satu kali, tidak berulang | |
| 9 | Belum ada QRIS/rekening di pengaturan | Dialog bayar memberi peringatan dan konfirmasi dinonaktifkan | |
| 10 | Struk | Nama, alamat, telepon, penutup dari Pengaturan; lebar 58 vs 80 mm mengubah kolom | |
| 11 | Pengaturan → buat kode pemulihan | Kode XXXX-XXXX-XXXX tampil sekali; tidak ada di Audit (hanya "Kode pemulihan PIN pemilik dibuat") | |
| 12 | Keluar, pilih pemilik, "Lupa PIN pemilik?", masukkan kode benar dan PIN baru | PIN baru berlaku; kode lama tidak berlaku; semua sesi pemilik dicabut | |
| 13 | Ulangi dengan kode salah 5 kali | Kunci 15 menit (hitung mundur dari server) walau aplikasi dimuat ulang; kode benar pun ditolak selama kunci | |
| 14 | `pnpm admin tenant:list`, `tenant:suspend --tenant T` lalu `tenant:activate` | Perangkat ditolak saat nonaktif; pulih setelah aktif | |
| 15 | Pemilik lupa PIN dan kode hilang: `owner:reset-pin --tenant T` tanpa `--konfirmasi-verifikasi` | Ditolak. Dengan flag: PIN baru tampil sekali, audit "PIN pemilik diatur ulang oleh penyedia" | |

## Uji tambahan sesi otonom 4 (cetak peramban, ketahanan, ekspor data)

Daftar centang lengkap dengan kolom temuan ada di `docs/UJI-MALAM.md` bagian 15 sampai 21. Ringkasan area dan cara memicunya:

- **Cetak struk lewat peramban (bagian 19):** "Cetak struk" di Chrome tanpa printer BLE membuka dialog cetak setelah toast gagal. CSS cetak: `@page` selebar 58 atau 80 mm, margin 0, hanya elemen struk. Uji pratinjau "Simpan sebagai PDF"; uji printer Bluetooth Classic sungguhan menunggu perangkat. Berbagi ke aplikasi cetak (RawBT) tidak dibangun (butuh tombol baru; ARCHITECTURE 9.3 #14).
- **Penjualan yatim (18.8 sampai 18.10):** hapus baris `shift.open` dari `outbox` di IndexedDB saat offline, lalu online. Penjualan harus tetap diterima dan Audit mencatat "perlu ditinjau". Urutan terbalik (penjualan datang sebelum buka shift) otomatis dipulihkan: shift pengganti diadopsi saat `shift.open` menyusul.
- **Perangkat dicabut di tengah jalan (20.1, 20.2):** transaksi tertunda tidak hilang di tablet dan terkirim lewat perangkat pengganti untuk laci yang sama, tanpa ganda.
- **Penyimpanan penuh (20.3):** teks baru menunggu persetujuan (ARCHITECTURE 9.3 #15).
- **Uji beban:** `pnpm test:beban` (3 perangkat, 5.000 transaksi; hasil di `docs/PERFORMA.md`), tidak ikut `pnpm check`.
- **Ekspor dan hapus data (bagian 21):** `pnpm admin tenant:export` dan `tenant:delete-data` (konfirmasi ganda), dicatat di `provider_audit`.
- **Catatan:** pada uji manual cetak printer fisik (bagian "Uji printer fisik"), lebar 80 mm kini mengikuti Pengaturan.
