# PRD Laci — SaaS Point of Sale untuk UMKM

Dec 11, 2026 · @Saka Aditya

Laci adalah aplikasi kasir yang dijual sekali jadi (bukan langganan) untuk warung kopi, toko kelontong, dan gerai kecil di Indonesia: cepat dipakai di jam sibuk, tetap jalan tanpa internet, dan laporan harian terbaca dalam satu layar. Nama "Laci" masih nama kerja.

## Ringkasan

Pemilik usaha kecil di Indonesia mencatat penjualan di buku tulis atau memakai aplikasi kasir yang fiturnya terlalu banyak untuk dipakai sambil melayani antrean. Hasilnya: stok tidak akurat, uang laci sering selisih, dan pemilik baru tahu untung-rugi di akhir bulan.

Laci menjawab dengan tiga taruhan produk:

- **Kasir secepat buku tulis.** Satu transaksi tunai selesai dalam tiga ketukan setelah item masuk keranjang.
- **Tidak pernah berhenti karena sinyal.** Semua fungsi kasir jalan offline dan tersinkron otomatis saat online.
- **Laporan yang langsung dijawab.** Layar ringkasan pemilik menjawab "omzet dan laba hari ini berapa, kasir mana yang selisih" tanpa membuka menu laporan.

Produk dijual sekali jadi: tidak ada paket, tagihan, batas pemakaian, atau pendaftaran mandiri. Pelanggan baru disiapkan oleh penjual lewat CLI penyedia (bagian "Penyiapan pelanggan"). Perangkat utama adalah HP/tablet Android dan browser; printer thermal Bluetooth opsional.

## Pengguna

Tiga persona menentukan prioritas. Kasir adalah pengguna terbanyak, pemilik adalah pembeli.

| Persona | Situasi kerja | Yang paling dibutuhkan | Alasan berhenti memakai |
| --- | --- | --- | --- |
| Bu Rina, pemilik warung kelontong, satu outlet, merangkap kasir | HP Android kelas menengah ke bawah, sinyal naik-turun, ratusan SKU, sebagian tanpa barcode | Cari produk cepat, rekap penjualan harian yang rapi | Setup awal terlalu lama, harus mengetik ratusan produk |
| Dimas, kasir kedai kopi | Tablet di meja kasir, antrean panjang di jam sibuk, banyak modifier (ukuran, gula, tambahan) | Pilih varian tanpa membuka banyak layar, bayar QRIS, cetak struk, tutup shift tanpa selisih | Layar lambat atau salah ketuk saat ramai |
| Pak Hendra, pemilik tiga gerai | Memantau dari rumah lewat HP, tidak ikut melayani | Omzet per gerai, kasir mana yang selisih, produk terlaris | Data terlambat atau tidak bisa dipercaya |

Pengguna di luar sasaran untuk versi 1: restoran dengan meja dan dapur (kitchen display), ritel dengan lebih dari sepuluh outlet, dan bisnis yang butuh faktur pajak penuh.

## Tujuan, non-tujuan, dan metrik

**Tujuan versi 1**

1. Pemilik baru bisa menjual produk pertamanya dalam 10 menit setelah penjual menyerahkan tautan aktivasi.
2. Kasir menyelesaikan transaksi tunai tanpa menunggu jaringan.
3. Pemilik melihat omzet, laba kotor, rincian metode pembayaran, dan selisih kas per kasir dari satu layar ringkasan.

**Bukan tujuan versi 1:** manajemen stok dan inventori, manajemen meja dan dapur, program loyalitas kompleks, akuntansi penuh, marketplace, dan integrasi e-commerce.

| Metrik | Definisi | Target 90 hari setelah peluncuran |
| --- | --- | --- |
| Waktu ke penjualan pertama | Aktivasi perangkat sampai transaksi pertama tersimpan | Median di bawah 10 menit |
| Waktu per transaksi | Dari item pertama masuk keranjang sampai pembayaran selesai | Median di bawah 25 detik untuk 3 item |
| Aktivasi | Outlet dengan minimal 10 transaksi dalam 7 hari pertama | 60% dari outlet baru |
| Retensi bulan ke-3 | Outlet yang masih punya transaksi mingguan | 70% |
| Kegagalan sinkronisasi | Transaksi offline yang butuh intervensi manual | Di bawah 0,1% |

Angka target adalah hipotesis awal dan perlu divalidasi dengan 10 sampai 15 pemilik usaha sebelum dikunci.

## Alur utama

**Transaksi di kasir**

1. Kasir membuka layar Jual: grid produk di kiri, keranjang di kanan (di HP: keranjang naik sebagai panel bawah).
2. Item masuk lewat ketuk produk, pindai barcode, atau pencarian. Produk bermodifier membuka lembar pilihan satu langkah.
3. Ketuk jumlah di keranjang untuk ubah kuantitas; geser item ke kiri untuk hapus, dengan opsi urungkan 5 detik.
4. Tombol Bayar menampilkan total dan tunai (saran uang pas dan pecahan terdekat), QRIS, debit, atau transfer.
5. Setelah bayar: layar sukses menampilkan kembalian dan pilihan cetak, kirim WhatsApp, atau lewati. Keranjang baru siap otomatis.

**Shift kasir**

1. Login dan buka shift: kasir masuk dengan PIN pribadi sesuai jadwalnya, lalu memasukkan modal awal laci. Satu laci hanya memiliki satu shift aktif; kasir berikutnya baru dapat membuka shift setelah shift sebelumnya ditutup.
2. Selama shift: kas masuk dan keluar dicatat dengan keterangan dan masuk ke log audit.
3. Tutup shift: kasir memasukkan kas fisik hasil perhitungan; sistem menampilkan selisih terhadap saldo kas seharusnya beserta rekap pembayaran non-tunai (QRIS, debit, transfer). Laporan dikirim ke pemilik dan kasir otomatis keluar.

**Offline**

1. Indikator status di pojok kasir: Online, Offline, atau Menyinkronkan (n tertunda).
2. Transaksi offline disimpan di perangkat dengan ID unik dan tersinkron berurutan saat sinyal kembali.
3. Pembayaran QRIS memakai gambar QRIS statis gerai yang disimpan di perangkat, jadi tetap jalan offline; kasir mengonfirmasi dana masuk secara manual dan transaksi tersimpan dengan nama kasir pengonfirmasi. Rekening transfer gerai juga tersedia offline.
4. Bila dua perangkat mengubah stok yang sama, sistem menjumlahkan perubahan, bukan menimpa nilai.

**Riwayat dan void transaksi**

1. Riwayat menampilkan seluruh transaksi lengkap dengan rincian item, metode bayar, referensi pembayaran, dan nama kasir. Kasir melihat transaksinya sendiri; pemilik melihat semuanya.
2. Kasir tidak dapat menghapus riwayat. Ia hanya dapat mengajukan void dengan alasan wajib (pilihan atau teks bebas).
3. Pengajuan void dikonfirmasi dengan PIN kasir, lalu dikirim ke pemilik beserta notifikasi. Transaksi tetap aktif sampai pemilik menyetujui atau menolak dari menu Riwayat; pemilik yang login juga dapat melakukan void sendiri.
4. Transaksi tidak pernah dihapus. Statusnya menjadi Void, dan pelaku, alasan, serta penyetuju tercatat permanen di log audit.

## Kebutuhan fungsional

P0 wajib ada saat rilis, P1 menyusul dalam 3 bulan, P2 setelah ada permintaan nyata.

| Modul | Kebutuhan | Prioritas |
| --- | --- | --- |
| Akses | Login dengan PIN 4 digit per pengguna; logout manual, dan otomatis setelah shift ditutup | P0 |
| Akses | Jadwal kerja per kasir (misalnya Pagi 07:00–15:00, Siang 15:00–23:00); login di luar jadwal tercatat di log audit | P0 |
| Akses | Peran Pemilik, Manajer, Kasir. Kasir hanya melihat menu Jual, Riwayat (transaksinya sendiri), dan Shift; omzet, laba, dan log audit hanya untuk pemilik dan manajer | P0 |
| Kasir | Grid produk dengan kategori, pencarian, pindai barcode kamera, keranjang, diskon per item dan per transaksi, catatan pesanan | P0 |
| Kasir | Modifier dan varian (ukuran, level gula, tambahan) dengan harga tambahan | P0 |
| Kasir | Tahan transaksi dan panggil kembali (antrean) | P0 |
| Pembayaran | Tunai dengan kalkulasi kembalian, QRIS, debit (nomor referensi EDC), dan transfer (nama pengirim atau referensi) | P0 |
| Pembayaran | Pecah pembayaran (sebagian tunai, sebagian non-tunai) | P1 |
| Struk | Struk digital via WhatsApp atau tautan, cetak thermal Bluetooth 58 dan 80 mm | P0 |
| Produk | CRUD produk, kategori, harga, barcode, dan foto (unggah dari kamera atau galeri, dikompres otomatis) | P0 |
| Produk | Tampilan kasir dapat dialihkan antara dengan foto dan ringkas | P0 |
| Produk | Impor dari CSV atau Excel dengan pratinjau dan perbaikan galat per baris | P0 |
| Riwayat | Daftar seluruh transaksi dengan filter (semua, tunai, non-tunai, void), rincian item, kasir, referensi pembayaran, dan struk yang dapat dilihat dan dicetak ulang | P0 |
| Riwayat | Void: kasir mengajukan dengan alasan wajib dan konfirmasi PIN, lalu pemilik menyetujui atau menolak dari akunnya; transaksi tidak pernah dihapus | P0 |
| Riwayat | Refund parsial dengan persetujuan pemilik | P1 |
| Shift | Buka shift dengan modal awal, satu shift aktif per laci, kas masuk dan keluar, tutup shift dengan kas fisik dan selisih | P0 |
| Shift | Rekap pembayaran non-tunai per shift (QRIS, debit, transfer) untuk rekonsiliasi | P0 |
| Shift | Daftar shift seluruh kasir untuk pemilik, termasuk selisih kas | P0 |
| Laporan | Ringkasan pemilik: omzet, laba kotor, jumlah transaksi, produk terlaris, omzet per jam, rincian metode pembayaran | P0 |
| Laporan | Ekspor CSV; laporan per kasir dan per jam | P1 |
| Audit | Log audit permanen: login, logout, shift, kas masuk dan keluar, void, perubahan harga | P0 |
| Multi-outlet | Banyak outlet dalam satu akun, laporan gabungan dan per outlet | P1 |
| Pengaturan gerai | Nama gerai, alamat, telepon, teks penutup, lebar kertas struk (58/80 mm), rekening transfer, dan gambar QRIS statis; hanya pemilik, hanya online, tercatat di audit (rekening dimasker). Dibawa ke semua perangkat agar kasir offline tetap melihatnya | P0 |
| Pemulihan PIN pemilik | Kode pemulihan 12 karakter (XXXX-XXXX-XXXX) dibuat pemilik di Pengaturan dan ditampilkan sekali; hanya hash disimpan; pemulihan lewat layar masuk, 5 salah mengunci 15 menit di server. Bila kode hilang: penyedia mengatur ulang PIN lewat CLI setelah verifikasi identitas | P0 |
| Pelanggan | Daftar pelanggan sederhana (nama, nomor HP). Ditiadakan dari versi 1 (tidak ada di desain) | P2 |
| Penyiapan pelanggan (CLI penyedia) | `pnpm admin`: buat pelanggan baru (gerai, laci, pemilik, PIN awal, kode pemulihan, tautan aktivasi sekali pakai), daftar, nonaktifkan/aktifkan, atur ulang PIN pemilik. Tanpa pendaftaran mandiri, paket, kuota, atau tagihan | P0 |
| Stok | Manajemen stok dan resep/bahan baku. Ditunda: belum dibutuhkan pada versi 1 | P2 |
| Integrasi | Ekspor ke aplikasi akuntansi, API publik | P2 |

**Aturan bisnis yang harus tegas**

- Transaksi yang sudah selesai tidak diedit; koreksi dilakukan lewat void atau refund yang tercatat pelakunya.
- Seluruh void dan refund membutuhkan persetujuan pemilik dari akun pemilik; kasir tidak dapat menghapus riwayat transaksi.
- Harga di struk adalah harga saat transaksi, bukan harga produk terkini.
- Login di luar jadwal kerja tetap dimungkinkan tetapi tercatat di log audit; pemilik dapat mengaktifkan pembatasan jadwal yang ketat.

## Kebutuhan non-fungsional

| Area | Persyaratan |
| --- | --- |
| Performa | Ketukan produk tampil di keranjang dalam 100 ms; buka layar Jual di bawah 2 detik pada HP Android dengan RAM 3 GB |
| Offline | Seluruh alur kasir, shift, dan riwayat 30 hari terakhir tersedia tanpa jaringan; antrean sinkron tahan terhadap aplikasi ditutup paksa |
| Keandalan | Ketersediaan layanan 99,9% per bulan; pencadangan harian dengan pemulihan yang diuji tiap kuartal |
| Keamanan | Enkripsi saat transit dan saat disimpan; PIN kasir di-hash; sesi perangkat bisa dicabut dari akun pemilik; log audit untuk void, refund, dan perubahan harga |
| Privasi | Kepatuhan pada UU Pelindungan Data Pribadi; data pelanggan minimum (nama, nomor HP); pemilik dapat mengekspor dan menghapus data akunnya |
| Aksesibilitas | Target sentuh minimal 44 px, kontras teks minimal 4,5:1, seluruh alur bisa dijalankan dengan keyboard di versi web |
| Lokalisasi | Bahasa Indonesia sebagai bawaan, format Rupiah tanpa desimal, zona waktu WIB/WITA/WIT per outlet |
| Skala | Satu outlet sibuk sanggup 5.000 transaksi per hari; satu akun sampai 50 outlet |

## Model data dan arsitektur

Pendekatan **offline-first**: aplikasi menulis ke basis data lokal di perangkat lebih dulu, lalu mengirim perubahan ke server lewat antrean. Server adalah sumber kebenaran untuk laporan dan sinkronisasi antarperangkat.

| Entitas | Atribut kunci | Catatan |
| --- | --- | --- |
| Akun (tenant) | nama usaha, status (aktif/nonaktif) | Semua data terisolasi per akun; tanpa paket atau tagihan |
| Pengaturan gerai | nama gerai, alamat, telepon, teks penutup struk, lebar kertas, bank, nomor rekening, atas nama, gambar QRIS | Satu baris per tenant; dibawa ke perangkat lewat sinkronisasi |
| Kode pemulihan | hash kode, waktu dibuat | Satu kode aktif per pemilik; kode asli tidak pernah disimpan |
| Outlet | nama, alamat, zona waktu, pengaturan struk | Satu akun punya banyak outlet |
| Pengguna | nama, peran, PIN ter-hash, jadwal kerja, outlet yang boleh diakses | Peran: Pemilik, Manajer, Kasir |
| Produk | nama, SKU, barcode, kategori, harga, harga modal, foto, grup modifier | Harga bisa berbeda per outlet |
| Transaksi | ID unik klien, outlet, kasir, shift, waktu, total, status | Tidak bisa diedit setelah selesai |
| Item transaksi | produk, harga saat itu, kuantitas, modifier, diskon | Salinan harga membuat laporan lama tetap benar |
| Pembayaran | transaksi, metode (tunai, QRIS, debit, transfer), jumlah, referensi, kasir pengonfirmasi (QRIS) | Satu transaksi bisa punya banyak pembayaran |
| Shift | kasir, waktu buka dan tutup, modal awal, kas masuk dan keluar, kas fisik, selisih | Satu shift aktif per laci |
| Pembatalan (void) | transaksi, pengaju, alasan, penyetuju, waktu | Hanya bisa ditambah; transaksi asal tidak dihapus |
| Log audit | pelaku, aksi, objek, waktu | Hanya bisa ditambah |

**Keputusan teknis yang perlu dikonfirmasi tim engineering:** aplikasi klien sebagai PWA atau native Android (usulan: PWA dulu untuk kecepatan rilis, dengan paket Android tipis untuk akses Bluetooth printer); penyelesaian konflik berbasis jurnal perubahan; ID transaksi dibuat di klien (UUID) agar aman saat offline.

## Prinsip desain UI/UX

1. **Satu layar, satu pekerjaan.** Layar Jual hanya untuk menjual. Pengaturan dan laporan ada di navigasi terpisah dan tidak mengganggu antrean.
2. **Jari dulu, keyboard belakangan.** Semua aksi kasir bisa dilakukan dengan ketukan; mengetik hanya untuk pencarian dan angka.
3. **Status selalu terlihat.** Jaringan, shift terbuka, dan jumlah item tertunda ada di bilah atas, tanpa pop-up.
4. **Salah ketuk bisa dibatalkan.** Hapus item, tahan transaksi, dan void menyediakan urungkan sebelum aksi menjadi permanen.
5. **Angka besar, kata sedikit.** Total, kembalian, dan stok memakai angka tabular besar; label singkat dalam bahasa sehari-hari ("Bayar", "Tahan", "Kas keluar").
6. **Default yang masuk akal, setup bertahap.** Penjual menyiapkan nama usaha dan pemilik; menu, rekening, dan QRIS bisa diisi sambil jualan.
7. **Kosong itu petunjuk.** Layar tanpa data menunjukkan langkah berikutnya, bukan ilustrasi dekoratif.
8. **Tampilan tenang.** Satu warna aksen untuk aksi utama, warna status (hijau, kuning, merah) hanya untuk makna, dan status tidak pernah dibedakan hanya dengan warna.

Prototipe interaktif untuk prinsip-prinsip ini tersedia di artifact desain terpisah.

## Model penjualan

Laci dijual sekali jadi, bukan langganan. Tidak ada paket, tagihan berulang, batas produk atau perangkat, percobaan gratis, maupun pendaftaran mandiri. Pelanggan baru dibuat oleh penjual (lihat "Penyiapan pelanggan"). Harga jual dan dukungan purnajual ditetapkan di luar produk.

## Penyiapan pelanggan

Penjual menjalankan `pnpm admin tenant:create` (hanya di mesin dengan akses basis data): hasilnya PIN awal pemilik dan kode pemulihan pertama (tampil sekali) serta tautan aktivasi HP pemilik (sekali pakai). Tablet kasir diaktifkan dengan tautan terpisah (`device:link`). Bila pemilik lupa PIN dan kode pemulihan hilang, penjual memverifikasi identitas pemilik lalu menjalankan `owner:reset-pin --konfirmasi-verifikasi` (langkah di `docs/RUNBOOK.md`).

## Roadmap dan kriteria lolos

| Fase | Durasi | Isi | Kriteria lolos ke fase berikutnya |
| --- | --- | --- | --- |
| 0. Validasi | 3 minggu | Wawancara 10 sampai 15 pemilik usaha, uji prototipe klik, kunci target metrik | Minimal 7 dari 10 penguji menyelesaikan transaksi tanpa bantuan |
| 1. MVP tertutup | 10 minggu | Login multi-kasir dengan jadwal, kasir, produk berfoto, shift dan rekonsiliasi kas, pembayaran tunai/QRIS/debit/transfer, riwayat dengan persetujuan void, struk, offline, ringkasan pemilik | 20 outlet pilot memakai 4 minggu berturut-turut; kegagalan sinkron di bawah 0,5% |
| 2. Rilis luas | 6 minggu | Impor CSV, peran tim, penyiapan pelanggan yang lebih ringan bagi penjual (tetap tanpa pendaftaran mandiri) | Aktivasi 50% atau lebih; penyiapan satu pelanggan di bawah 30 menit |
| 3. Pertumbuhan | Berkelanjutan | Multi-outlet, pelanggan, pecah bayar, manajemen stok dan resep/bahan baku (bila terbukti dibutuhkan), laporan lanjutan | Retensi bulan ke-3 di atas 70% |

Durasi adalah estimasi untuk tim kecil (2 engineer, 1 desainer, 1 product) dan perlu dikonfirmasi.

## Risiko dan pertanyaan terbuka

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Sinkronisasi offline menghasilkan data ganda atau stok salah | Kehilangan kepercayaan pemilik | ID klien unik, jurnal perubahan, uji kekacauan jaringan sebelum pilot |
| Printer Bluetooth beragam dan tidak stabil | Struk gagal cetak di jam sibuk | Daftar perangkat yang diuji, cetak ulang satu ketukan, struk digital sebagai cadangan |
| Setup awal terlalu berat | Pengguna berhenti sebelum jualan pertama | Impor CSV, contoh produk, penyiapan awal oleh penjual |
| Persaingan dari aplikasi kasir gratis yang sudah besar | Akuisisi mahal | Fokus pada kecepatan kasir dan offline; harga sekali jadi tanpa biaya bulanan; kemitraan dengan komunitas usaha |
| Biaya QRIS dan regulasi pembayaran | Margin dan kepatuhan | Gunakan penyedia pembayaran berlisensi, jangan menyimpan dana pelanggan |

**Pertanyaan terbuka**

- [ ] Segmen mana yang dimasuki dulu: kedai kopi/makanan atau toko kelontong?
- [ ] PWA dulu atau langsung aplikasi Android native?
- [ ] Berapa harga jual sekali jadi dan bagaimana dukungan purnajualnya dibiayai?
- [ ] Perlukah QRIS dinamis dari penyedia berlisensi nanti? (v1 memakai QRIS statis gerai dengan konfirmasi manual)
- [ ] Apakah perlu fitur faktur dan pajak (PPN) di versi 1 untuk pelanggan yang berstatus PKP?
