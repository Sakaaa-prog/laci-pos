# PRD Laci — SaaS Point of Sale untuk UMKM

Dec 11, 2026 · @Saka Aditya

Laci adalah aplikasi kasir berbasis langganan untuk warung kopi, toko kelontong, dan gerai kecil di Indonesia: cepat dipakai di jam sibuk, tetap jalan tanpa internet, dan laporan harian terbaca dalam satu layar. Nama "Laci" masih nama kerja.

## Ringkasan

Pemilik usaha kecil di Indonesia mencatat penjualan di buku tulis atau memakai aplikasi kasir yang fiturnya terlalu banyak untuk dipakai sambil melayani antrean. Hasilnya: stok tidak akurat, uang laci sering selisih, dan pemilik baru tahu untung-rugi di akhir bulan.

Laci menjawab dengan tiga taruhan produk:

- **Kasir secepat buku tulis.** Satu transaksi tunai selesai dalam tiga ketukan setelah item masuk keranjang.
- **Tidak pernah berhenti karena sinyal.** Semua fungsi kasir jalan offline dan tersinkron otomatis saat online.
- **Laporan yang langsung dijawab.** Layar ringkasan pemilik menjawab "omzet dan laba hari ini berapa, kasir mana yang selisih" tanpa membuka menu laporan.

Produk dijual sebagai langganan bulanan per outlet. Perangkat utama adalah HP/tablet Android dan browser; printer thermal Bluetooth opsional.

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

1. Pemilik baru bisa menjual produk pertamanya dalam 10 menit setelah mendaftar.
2. Kasir menyelesaikan transaksi tunai tanpa menunggu jaringan.
3. Pemilik melihat omzet, laba kotor, rincian metode pembayaran, dan selisih kas per kasir dari satu layar ringkasan.

**Bukan tujuan versi 1:** manajemen stok dan inventori, manajemen meja dan dapur, program loyalitas kompleks, akuntansi penuh, marketplace, dan integrasi e-commerce.

| Metrik | Definisi | Target 90 hari setelah peluncuran |
| --- | --- | --- |
| Waktu ke penjualan pertama | Daftar sampai transaksi pertama tersimpan | Median di bawah 10 menit |
| Waktu per transaksi | Dari item pertama masuk keranjang sampai pembayaran selesai | Median di bawah 25 detik untuk 3 item |
| Aktivasi | Outlet dengan minimal 10 transaksi dalam 7 hari pertama | 60% dari outlet baru |
| Retensi bulan ke-3 | Outlet berbayar yang masih punya transaksi mingguan | 70% |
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
3. Pembayaran QRIS dinamis butuh jaringan; saat offline tombolnya nonaktif dengan alasan yang jelas, dan metode lain (tunai, debit, transfer) tetap tersedia.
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
| Pelanggan | Daftar pelanggan sederhana (nama, nomor HP) | P1 |
| Akun dan tagihan | Pendaftaran, percobaan gratis 14 hari, pembayaran langganan, pemulihan akun | P0 |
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
| Akun (tenant) | nama usaha, paket, status tagihan | Semua data terisolasi per akun |
| Outlet | nama, alamat, zona waktu, pengaturan struk | Satu akun punya banyak outlet |
| Pengguna | nama, peran, PIN ter-hash, jadwal kerja, outlet yang boleh diakses | Peran: Pemilik, Manajer, Kasir |
| Produk | nama, SKU, barcode, kategori, harga, harga modal, foto, grup modifier | Harga bisa berbeda per outlet |
| Transaksi | ID unik klien, outlet, kasir, shift, waktu, total, status | Tidak bisa diedit setelah selesai |
| Item transaksi | produk, harga saat itu, kuantitas, modifier, diskon | Salinan harga membuat laporan lama tetap benar |
| Pembayaran | transaksi, metode (tunai, QRIS, debit, transfer), jumlah, referensi | Satu transaksi bisa punya banyak pembayaran |
| Shift | kasir, waktu buka dan tutup, modal awal, kas masuk dan keluar, kas fisik, selisih | Satu shift aktif per laci |
| Pembatalan (void) | transaksi, pengaju, alasan, penyetuju, waktu | Hanya bisa ditambah; transaksi asal tidak dihapus |
| Pelanggan | nama, nomor HP | Opsional di transaksi |
| Log audit | pelaku, aksi, objek, waktu | Hanya bisa ditambah |

**Keputusan teknis yang perlu dikonfirmasi tim engineering:** aplikasi klien sebagai PWA atau native Android (usulan: PWA dulu untuk kecepatan rilis, dengan paket Android tipis untuk akses Bluetooth printer); penyelesaian konflik berbasis jurnal perubahan; ID transaksi dibuat di klien (UUID) agar aman saat offline.

## Prinsip desain UI/UX

1. **Satu layar, satu pekerjaan.** Layar Jual hanya untuk menjual. Pengaturan dan laporan ada di navigasi terpisah dan tidak mengganggu antrean.
2. **Jari dulu, keyboard belakangan.** Semua aksi kasir bisa dilakukan dengan ketukan; mengetik hanya untuk pencarian dan angka.
3. **Status selalu terlihat.** Jaringan, shift terbuka, dan jumlah item tertunda ada di bilah atas, tanpa pop-up.
4. **Salah ketuk bisa dibatalkan.** Hapus item, tahan transaksi, dan void menyediakan urungkan sebelum aksi menjadi permanen.
5. **Angka besar, kata sedikit.** Total, kembalian, dan stok memakai angka tabular besar; label singkat dalam bahasa sehari-hari ("Bayar", "Tahan", "Kas keluar").
6. **Default yang masuk akal, setup bertahap.** Pendaftaran meminta nama usaha dan satu produk; sisanya bisa diisi sambil jualan.
7. **Kosong itu petunjuk.** Layar tanpa data menunjukkan langkah berikutnya, bukan ilustrasi dekoratif.
8. **Tampilan tenang.** Satu warna aksen untuk aksi utama, warna status (hijau, kuning, merah) hanya untuk makna, dan status tidak pernah dibedakan hanya dengan warna.

Prototipe interaktif untuk prinsip-prinsip ini tersedia di artifact desain terpisah.

## Harga dan paket

Langganan per outlet per bulan, tanpa komisi transaksi. Angka di bawah adalah asumsi awal untuk diuji dengan calon pelanggan.

| Paket | Harga per outlet per bulan | Isi |
| --- | --- | --- |
| Gratis | Rp0 | 1 perangkat, 50 produk, laporan harian dasar |
| Usaha | Rp79.000 | Produk tak terbatas, 3 perangkat, stok, shift, cetak struk, ekspor CSV |
| Tumbuh | Rp199.000 | Semua paket Usaha, multi-outlet, laporan lintas outlet, peran dan izin lengkap, dukungan prioritas |

Percobaan 14 hari untuk paket berbayar tanpa kartu kredit. Pembayaran langganan lewat QRIS, transfer virtual account, atau e-wallet. Paket Gratis menjadi saluran akuisisi utama; pemicu upgrade adalah batas produk dan perangkat.

## Roadmap dan kriteria lolos

| Fase | Durasi | Isi | Kriteria lolos ke fase berikutnya |
| --- | --- | --- | --- |
| 0. Validasi | 3 minggu | Wawancara 10 sampai 15 pemilik usaha, uji prototipe klik, kunci target metrik | Minimal 7 dari 10 penguji menyelesaikan transaksi tanpa bantuan |
| 1. MVP tertutup | 10 minggu | Login multi-kasir dengan jadwal, kasir, produk berfoto, shift dan rekonsiliasi kas, pembayaran tunai/QRIS/debit/transfer, riwayat dengan persetujuan void, struk, offline, ringkasan pemilik | 20 outlet pilot memakai 4 minggu berturut-turut; kegagalan sinkron di bawah 0,5% |
| 2. Rilis publik | 6 minggu | Pendaftaran mandiri, tagihan langganan, impor CSV, peran tim, onboarding | Aktivasi 50% atau lebih; tagihan berjalan tanpa intervensi manual |
| 3. Pertumbuhan | Berkelanjutan | Multi-outlet, pelanggan, pecah bayar, manajemen stok dan resep/bahan baku (bila terbukti dibutuhkan), laporan lanjutan | Retensi bulan ke-3 di atas 70% |

Durasi adalah estimasi untuk tim kecil (2 engineer, 1 desainer, 1 product) dan perlu dikonfirmasi.

## Risiko dan pertanyaan terbuka

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Sinkronisasi offline menghasilkan data ganda atau stok salah | Kehilangan kepercayaan pemilik | ID klien unik, jurnal perubahan, uji kekacauan jaringan sebelum pilot |
| Printer Bluetooth beragam dan tidak stabil | Struk gagal cetak di jam sibuk | Daftar perangkat yang diuji, cetak ulang satu ketukan, struk digital sebagai cadangan |
| Setup awal terlalu berat | Pengguna berhenti sebelum jualan pertama | Impor CSV, contoh produk, onboarding bertahap |
| Persaingan dari aplikasi kasir gratis yang sudah besar | Akuisisi mahal | Fokus pada kecepatan kasir dan offline; paket Gratis; kemitraan dengan komunitas usaha |
| Biaya QRIS dan regulasi pembayaran | Margin dan kepatuhan | Gunakan penyedia pembayaran berlisensi, jangan menyimpan dana pelanggan |

**Pertanyaan terbuka**

- [ ] Segmen mana yang dimasuki dulu: kedai kopi/makanan atau toko kelontong?
- [ ] PWA dulu atau langsung aplikasi Android native?
- [ ] Penyedia QRIS dan pembayaran langganan apa yang dipakai?
- [ ] Apakah paket Gratis cukup membiayai dukungan pelanggan?
- [ ] Apakah perlu fitur faktur dan pajak (PPN) di versi 1 untuk pelanggan yang berstatus PKP?
