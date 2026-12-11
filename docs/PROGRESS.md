# Kemajuan pengerjaan

Rencana ringkas: kerjakan irisan 0 sampai 14 dari `ARCHITECTURE.md` bagian 8 secara berurutan. Tiap irisan: implementasi sesuai desain, tes + lint + typecheck lulus, commit dan push, catatan 3 baris di bawah.

Berhenti dan lapor bila: irisan berikutnya "menunggu desain"; keputusan tak bisa dibatalkan dan dua arah; tes tak lulus setelah beberapa upaya; butuh kunci rahasia atau akun yang belum ada.

## Log irisan

### Irisan 0: Fondasi dan spike (selesai sebagian)
- Selesai: monorepo pnpm, CI GitHub Actions, PWA terpasang dan terbuka offline (uji e2e), token desain + font dihosting sendiri, API Hono dengan migrator SQL dan uji PGlite, spike performa (p95 21 ms pada 500 produk, CPU 4x lebih lambat), perintah di CLAUDE.md.
- Keputusan kecil: migrasi SQL tulisan tangan (bukan drizzle-kit) agar RLS dan trigger terkendali; uji API memakai PGlite tanpa Docker; Dexie dipertahankan; ikon PWA polos huruf L (sementara, bukan bagian desain).
- Menunggu (butuh perangkat/akun, tercatat di `docs/spikes/irisan-0.md`): spike printer fisik, pengukuran di HP RAM 3 GB, staging di hosting Singapura. Irisan 9 akan membangun encoder ESC/POS di belakang `PrinterTransport` dengan transport diuji memakai tiruan.

### Irisan 1: Tenant, RLS, provisioning, aktivasi, snapshot (selesai)
- Selesai: migrasi tenant/outlet/laci/perangkat/pengguna/jadwal/katalog/modifier dengan RLS (peran `laci_app` + `withTenant`), CLI provisioning (`pnpm --filter @laci/api provision`), data contoh Kedai Pelita (3 pengguna, 14 produk, 3 grup modifier), aktivasi sekali pakai, `GET /sync/snapshot`, Dexie + `applySnapshot`, batas Gratis (50 produk, 1 perangkat laci per outlet; HP pemilik tidak dihitung). Uji RLS, aktivasi, pencabutan, batas paket, dan e2e aktivasi lulus.
- Keputusan kecil: Drizzle diganti SQL langsung + zod (migrasi tulisan tangan perlu RLS/trigger); PIN memakai PBKDF2-SHA256 120k iterasi yang sama di server dan klien (WebCrypto), bukan argon2id; `pnpm dev:api:mem` menjalankan API di PGlite tanpa Docker (rute `/__dev/link` hanya di server itu); kegagalan aktivasi hanya dicatat di konsol (tidak ada teks di desain).
- Untuk irisan 2: jam/jadwal dihitung di klien dengan menit sejak tengah malam; hash PIN dan jadwal sudah ada di Dexie `users`; penguncian PIN butuh kolom lokal (belum ada di snapshot).

### Irisan 2: Layar masuk dan kerangka aplikasi (selesai)
- Selesai: layar masuk (kartu pengguna + chip status, PIN, titik, tombol angka), login offline (hash PBKDF2 lokal), penguncian 5x salah/5 menit dengan buka kunci pemilik lewat CLI (`pin:unlock`, `pinUnlockedAt` di snapshot), audit login/logout/di luar jadwal ke Dexie, navigasi per peran, bilah atas (jam zona outlet, pil jaringan, Keluar), toast, kalimat untuk kasir di layar < 768 px. Uji unit (auth, jadwal, audit) dan e2e (ukuran/warna, alur, offline) lulus.
- Keputusan kecil: petunjuk PIN prototipe tidak dibawa; layar masuk responsif (wrap) agar pemilik bisa masuk di HP; header 64 px border-box; CSS reset ditaruh di `@layer base` (reset tanpa layer menimpa utilitas Tailwind); perbedaan dicatat di ARCHITECTURE 9.3.
- Untuk irisan 3: audit baru tersimpan lokal (`audit` di Dexie), belum masuk outbox; `openShiftUserIds` di App.tsx masih kosong dan `shiftLine`/landing kasir ke "shift" menunggu data shift; `navigator.onLine` tidak andal (Playwright offline tetap "Online"), pil jaringan butuh deteksi sungguhan di irisan 4.

### Irisan 3: Penjualan tunai pertama ujung ke ujung (selesai)
- Selesai: buka shift (formulir desain), grid produk, keranjang −/+ dengan "Urungkan", lembar modifier (Ukuran/Gula/Tambahan), bayar tunai (saran uang pas), layar sukses, outbox transaksional, mesin kirim (`flush`, satu penerbangan), `POST /sync/push` idempoten (`shift.open`, `sale.create`, `audit.log`), tabel shift/transaksi/audit dengan trigger hanya-tambah, snapshot membawa nomor struk terakhir laci. Tiga ketukan (Bayar, Uang pas, Terima tunai) diuji; penjualan offline terkirim setelah online diuji.
- Keputusan kecil: server tidak pernah menolak penjualan karena total/nomor struk beda, hanya menandai (`flags`); shift bentrok diterima dengan `conflict`; modal awal diisi 200000 seperti desain; modifier "Gula" di-render "gula normal" (aturan khusus nama grup); cart disimpan di sesi dan dikosongkan saat login/logout; nomor struk dari penghitung per laci (`#n`, awalan laci hanya bila >1 laci).
- Untuk irisan 4: `navigator.onLine` tidak andal, butuh deteksi koneksi sungguhan (ping `/health` + hasil flush) untuk pil Online/Offline; indikator "n tertunda" sudah dari hitung transaksi `sync=pending`; tombol cetak/WhatsApp di dialog sukses menunggu irisan 9; diskon, tahan, cari, kategori, toggle foto menunggu irisan 5.

### Irisan 4: Pengerasan offline (selesai)
- Selesai: deteksi koneksi sungguhan (`sync/connectivity.ts`: hasil fetch API + ping `/health` tiap 8 dtk, bukan `navigator.onLine`), pil "Online" / "Offline · n tertunda", backoff 2→60 dtk pada kirim ulang, `navigator.storage.persist()`, uji kekacauan API (3 benih × 40 penjualan: jaringan putus, jawaban hilang, paket ganda → tepat N transaksi), e2e pil dan antrean tahan muat ulang saat offline.
- Keputusan kecil: "ditutup paksa" disimulasikan dengan muat ulang halaman karena antrean ada di IndexedDB yang ditulis satu transaksi dengan datanya; Background Sync tidak dipakai (timer + event online sudah cukup di Chrome tablet); pencacah tertunda = transaksi `sync=pending`.
- Untuk irisan 5: keranjang penuh (cari, chip kategori, toggle foto, diskon 10%, tahan/antrean, Urungkan sudah ada); pembayaran non-tunai di irisan 6.

### Irisan 5: Keranjang lengkap (selesai)
- Selesai: pencarian (nama, SKU, barcode; Enter pada barcode persis langsung menambah), chip kategori, toggle foto/ringkas (tinggi 148/84 px), diskon 10% (hitung ulang server), Tahan pesanan + Antrean (tukar saat keranjang terisi, seperti desain), Urungkan 4,5 dtk dari irisan 3. Keranjang, diskon, dan antrean dikosongkan saat login/logout. Uji harga snapshot (struk lama tidak berubah) dan e2e alur tahan/panggil.
- Keputusan kecil: filter, kata kunci, dan tampilan foto disimpan di state layar Jual (reset saat pindah layar), sedangkan keranjang/antrean/diskon di sesi; modifier Gula bernama tetap "gula …".
- Untuk irisan 6: PayDialog hanya Tunai; tambah QRIS/Debit/Transfer lewat `PaymentProvider` mock (QRIS hanya online, konfirmasi manual), kolom referensi sesuai desain.

### Irisan 6: Pembayaran non-tunai (selesai)
- Selesai: dialog bayar dengan Tunai/QRIS/Debit/Transfer sesuai desain; antarmuka `PaymentProvider` + `MockPaymentProvider` di server, `POST /payments/qris` (hanya perangkat laci, kode berlaku 5 menit, dibuat ulang saat kedaluwarsa); QRIS nonaktif offline dengan teks desain; debit/transfer wajib referensi dan tersimpan di `payments.reference`; `provider_ref` QRIS tersimpan. Uji API + e2e.
- Keputusan kecil: kisi QR memakai rumus gambar desain (bukan kode yang bisa dipindai; penyedia nyata menggantinya nanti); teks rekening "BCA 123 456 7890 a.n. Kedai Pelita" persis desain (masih tertanam, belum dari data tenant; perlu keputusan saat pilot); konfirmasi QRIS tetap manual.
- Untuk irisan 7: shift penuh (kas masuk/keluar, tutup shift, selisih, ringkasan) per desain Main layar Shift; endpoint push `shift.close`, `cash.movement`.

### Irisan 7: Shift lengkap (selesai)
- Selesai: layar Shift kasir (ringkasan kas tunai, rekap non-tunai, kas masuk/keluar dengan log, tutup shift dengan teks selisih desain, keluar otomatis + catatan di layar masuk), daftar shift hari ini untuk pemilik, formulir buka shift + pesan satu shift per laci. Server: `cash.movement` dan `shift.close` (saldo seharusnya dihitung ulang server dengan `shiftSummary` yang sama dengan klien; tutup ganda ditolak). Uji: shared, web, API (hitungan server = klien dengan void dan non-tunai), e2e.
- Keputusan kecil: catatan layar masuk persis desain "…seharusnya. Laporan telah dikirim ke pemilik." (desain menghasilkan "kas.. Laporan" bila selisih nol: titik ganda ikut desain, perlu dilaporkan ke pengguna); tutup shift tidak menulis audit logout terpisah (desain juga tidak); daftar shift pemilik membaca data lokal perangkat (pemilik di tablet laci yang sama); sinkronisasi tarik data shift lintas perangkat belum ada, dibutuhkan bila pemilik memakai tablet lain.
- Untuk irisan 8: Riwayat (hari ini) + tampilan struk dari data lokal; teks struk harus cocok desain; filter Semua/Tunai/Non-tunai/Void.

### Irisan 8: Riwayat dan lihat struk (selesai)
- Selesai: layar Riwayat (kolom dan urutan desain, terbaru di atas, filter Semua/Tunai/Non-tunai/Void, subjudul per peran, "Tidak ada transaksi untuk filter ini."), hanya transaksi hari ini (tanggal bisnis zona gerai), kasir hanya miliknya, pemilik semua; dialog "Struk transaksi" 300 px bergaya struk (harga saat transaksi, Ref, banner VOID). Uji unit filter + e2e.
- Keputusan kecil: kolom terakhir (void/Setujui/Tolak) sengaja kosong sampai irisan 10; tombol "Cetak struk" di struk menunggu irisan 9; struk memakai nama produk tanpa detail modifier, persis desain (detail modifier hanya di keranjang); pemilik hanya melihat transaksi yang ada di perangkat ini sampai ada tarik data lintas perangkat (relevan irisan 12/13: ringkasan dihitung server).
- Untuk irisan 9: cetak ESC/POS lewat transport palsu (`PrinterTransport`), tombol "Cetak struk"/"Struk dicetak" + toast "Struk dikirim ke printer Bluetooth.", WhatsApp wa.me teks + toast "Tautan struk digital disiapkan untuk dikirim."; printer fisik belum bisa diuji di sini.

### Irisan 9: Cetak struk dan WhatsApp (selesai)
- Selesai: encoder ESC/POS 58 mm (32 kolom) di belakang `PrinterTransport` (`WebBluetoothTransport` BLE + `FakeTransport` untuk uji), teks struk bersama, tombol "Cetak struk"/"Struk dicetak" di dialog sukses dan struk Riwayat (cetak ulang), toast "Struk dikirim ke printer Bluetooth.", WhatsApp `wa.me` + toast "Tautan struk digital disiapkan untuk dikirim.". Uji unit encoder + e2e (printer gagal, pulih, WhatsApp, cetak ulang).
- Keputusan kecil: kegagalan printer tidak menyentuh transaksi; label tombol tidak berubah saat gagal. Toast kegagalan "Struk belum tercetak..." adalah tambahan di luar desain, dicatat di ARCHITECTURE 9.3 dengan status **menunggu persetujuan pengguna**.
- Belum terverifikasi pada printer fisik (lihat `docs/spikes/irisan-0.md`).

### Irisan 10: Void (selesai)
- Selesai: dialog "Void transaksi" (alasan pilihan/teks, PIN kasir, Enter), dialog "Permintaan telah dikirim", baris "Void menunggu persetujuan (alasan)", tombol void kasir (nonaktif saat menunggu/void), Setujui/Tolak untuk pemilik dan manajer, filter Void memuat yang menunggu. Server: migrasi `0004_void.sql` (`void_requests`, indeks unik parsial, trigger hanya-keputusan, RLS), mutasi `void.request` dan `void.decide` (kasir tidak boleh memutuskan, keputusan/permintaan ganda tidak berefek, ditolak boleh diajukan lagi). Setiap langkah masuk audit. Uji API (5), unit filter, e2e alur tolak lalu setujui.
- Keputusan kecil: PIN diverifikasi terhadap kasir yang sedang masuk (prototipe tidak memverifikasi); salah PIN di dialog void tidak menambah penguncian login; tombol void tidak tampil untuk pemilik (ARCHITECTURE 9.1); keterangan "Void: alasan · disetujui X" ada di blok desain yang disembunyikan, jadi tidak ditampilkan; keputusan pemilik terbaca lokal di tablet yang sama (pull lintas perangkat belum ada, sama seperti catatan irisan 8).
- Untuk irisan 11: layar Audit pemilik membaca `audit` lokal hari ini; teks baris dari `auditText` sudah mencakup void_request/approve/reject.

### Irisan 11: Layar Audit pemilik (selesai)
- Selesai: layar "Log audit" (kolom jam, nama, teks; hanya hari ini; terbaru di atas) untuk pemilik dan manajer, dari tabel `audit` lokal; teks baris dirender dari `auditText` dan diuji untuk semua jenis peristiwa. Trigger hanya-tambah di server sudah diuji sejak irisan 3 (UPDATE/DELETE ditolak). Uji unit + e2e.
- Keputusan kecil: urutan seri pada milidetik yang sama diatur (login lalu "di luar jadwal"); log tampil dari perangkat ini saja (pull lintas perangkat belum ada, sama seperti irisan 8 dan 10).
- Untuk irisan 12: Ringkasan pemilik di tablet (omzet, transaksi, rata-rata, laba kotor, omzet per jam, terlaris, metode bayar); void tidak dihitung; laba memakai `cost` di item transaksi.

### Irisan 12: Ringkasan pemilik di tablet (selesai)
- Selesai: layar Ringkasan (omzet, jumlah transaksi, rata-rata, laba kotor, omzet per jam 07–14 dengan jam berjalan lebih tua, produk terlaris top 5, metode pembayaran dengan persen) dari transaksi lokal hari ini. Void dan hari lain tidak dihitung. Uji unit dengan hitungan tangan (omzet 116.000, laba 75.000, dsb.) dan e2e.
- Keputusan kecil: laba kotor = omzet setelah diskon − (harga modal tersimpan di baris × kuantitas); prototipe desain mengabaikan diskon, ARCHITECTURE 5 menyebut "setelah diskon", jadi mengikuti ARCHITECTURE; grafik jam diperluas bila ada penjualan di luar 07–14 (desain tetap 07–14); angka hanya dari perangkat ini.
- Untuk irisan 13: layar Owner (HP) dihitung server lintas gerai, jadi butuh endpoint laporan di API untuk perangkat pemilik (`kind: owner`); baca `docs/design/Owner.dc.html` dulu.

### Irisan 13: Ringkasan bisnis di HP / Owner (selesai)
- Selesai: `GET /reports/owner` (hanya perangkat pemilik; lintas gerai, tanggal bisnis per zona waktu gerai, void tidak dihitung, ditolak untuk perangkat laci) dan layar Owner: Hari ini / 7 hari, kartu omzet, "Per gerai" yang bisa dibuka (transaksi, rata-rata, terlaris, teks selisih laci), "Perlu tindak lanjut" (selisih kas kurang, void menunggu). Tampil pada lebar HP untuk pemilik/manajer; laporan terakhir disimpan di Dexie untuk dibuka tanpa jaringan. Uji API dua gerai dengan hitungan tangan + isolasi tenant, unit teks, e2e HP (390 px) termasuk offline.
- Keputusan kecil: peringatan hanya menghitung selisih kurang (desain tidak punya teks untuk lebih) dan void yang diajukan hari ini; gerai diurut omzet menurun, gerai pertama terbuka; catatan kaki "Data contoh untuk prototipe." tidak ditampilkan (dicatat di ARCHITECTURE 9.3); kerangka atas (nama usaha, Keluar) dari irisan 2 tetap dipakai di HP agar pemilik bisa keluar; proxy dev/preview menambah `/reports` (di produksi rute ini harus ikut diteruskan ke API); `manifest.orientation` masih landscape (milik tablet), perlu ditinjau saat PWA pemilik dipasang di HP.
- Untuk irisan 14: kesiapan pilot (cadangan + uji pemulihan, pemantauan sinkron, pembatasan laju, uji beban 5.000 transaksi/hari, push opsional). Cadangan/pemulihan di staging butuh akun hosting yang belum ada: kerjakan yang bisa lokal (pembatasan laju, uji beban di PGlite/Docker, metrik sinkron, skrip cadangan+pulihkan) dan lapor sisanya.

### Irisan 14: Kesiapan pilot (selesai sebagian: yang bisa lokal selesai, sisanya butuh akun/perangkat)
- Selesai: pembatas laju (aktivasi/perangkat/QRIS; 429 sebelum mutasi diproses), pemantauan sinkron (`/ops/metrics` berbasis `OPS_TOKEN` + log JSON penolakan/galat), uji beban 5.000 transaksi (`pnpm --filter @laci/api load`: 211 trx/dtk di PGlite, laporan pemilik 60 ms), skrip `infra/backup.sh` dan `infra/restore-check.sh`, ringkasan status di `docs/PILOT.md`. Push notifikasi dilewati (opsional).
- Belum terverifikasi: cadangan dan pemulihan (mesin ini tanpa Docker/pg_dump/psql), staging Singapura (butuh akun), printer fisik dan HP RAM 3 GB (butuh perangkat).
- Seluruh irisan 0 sampai 14 telah dikerjakan. Hal yang perlu keputusan/tindakan pengguna ada di bagian "Menunggu" di bawah.

## Sinkron desain Main.dc.html (pembaruan pemilik produk, irisan 16 sampai 20)

Desain diperbarui (commit `1a75dfa`). Irisan 16 sampai 20 menerapkannya satu per satu.

### Irisan 16: Diskon persen (selesai)
- Selesai: tombol diskon 10% diganti kolom "Diskon" (label, `aria-label` "Diskon dalam persen", placeholder 0, tanda %) yang hanya menerima angka 0 sampai 100 (`parseDiscountPercent` di shared); baris keranjang "Diskon n%". Server tetap menghitung ulang subtotal/diskon/total dan menandai `total_mismatch` tanpa menolak penjualan; persen di luar 0 sampai 100 ditolak oleh skema. Uji: shared (parser, pembulatan 15%/7%/100%), API (15% cocok, total salah ditandai, 101 ditolak), e2e diperbarui.
- Catatan lingkungan: e2e `jual.spec.ts:17` (struk "#1") gagal di mesin ini baik sebelum maupun sesudah perubahan, karena server dev (`dev:api:mem`, Vite) yang sudah berjalan dipakai ulang (`reuseExistingServer`) dan menyimpan keadaan dari sesi lain. Bukan akibat irisan ini.

### Irisan 17: Hapus laba kotor dan harga modal (selesai)
- Selesai: kartu "Laba kotor" dihapus dari Ringkasan tablet (grid 3 kolom seperti desain); `summarize` tanpa `profit`; `cost` dihapus dari snapshot, mutasi `sale.create`, keranjang, `createSale`, sinkron snapshot, CLI provisioning, dan seed (14 produk tanpa harga modal). Migrasi `0005_hapus_harga_modal.sql` menghapus kolom `products.cost` dan `transaction_items.cost` (data modal lama hilang, disengaja). `/reports/owner` tidak pernah memuat laba, jadi tidak berubah. Mutasi lama di outbox perangkat yang masih membawa `cost` tetap diterima (zod membuang kunci tak dikenal). ARCHITECTURE 4.2/4.3/4.7/8 diperbarui. Uji: kolom `cost` tidak ada lagi (API), uji ringkasan disesuaikan, e2e memastikan "Laba kotor" tidak tampil.
- Catatan: server dev (`dev:api:mem`, Vite) dari sesi lain masih berjalan sejak 12:01 dan dipakai ulang oleh Playwright; keadaannya menumpuk dan membuat e2e `jual.spec.ts` gagal (6 gagal, tanpa kaitan dengan perubahan). Saya tidak menghentikan proses yang bukan saya mulai. Uji unit dan API hijau. Hentikan server itu lalu jalankan `pnpm e2e` untuk verifikasi bersih.

### Sinkron teks desain kecil (selesai, sebelum irisan 18)
- Teks dialog PIN void "Masukkan PIN untuk mengajukan pembatalan (void) transaksi.", dialog "Permintaan telah dikirim" "Pembatalan (void) transaksi … menunggu persetujuan pemilik. Permintaan diteruskan ke pemilik beserta notifikasi.", catatan tutup shift tanpa titik ganda, toast gagal cetak "Struk belum tercetak. Periksa sambungan printer Bluetooth, lalu coba lagi." (disetujui pemilik produk; ARCHITECTURE 9.3 dan 9.4 diperbarui). Subjudul Audit "…perubahan menu…" ikut irisan 20.

### Irisan 18: Tampilan baris Riwayat (selesai)
- Selesai: kolom Item memakai `ItemsCell` (tidak dipotong, `overflow-wrap:anywhere`, tinggi mengikuti isi); status void di baris tersendiri di atas daftar item ("Void disetujui" merah #A3231B; "Void menunggu persetujuan · Alasan: …" cokelat #7A4300, 12 px tebal); padding baris 8 px, tinggi minimum 52 px; kolom Kasir tetap dipotong seperti desain. Uji tampilan (jsdom): pesanan 10 item dengan alasan panjang tanpa spasi → teks utuh, tag elemen terpisah, tak ada kelas `truncate`/`nowrap`/`overflow-hidden`. e2e disesuaikan dengan teks baru.
- Batas uji: jsdom tidak menghitung tata letak, jadi pengukuran tinggi nyata dan perbandingan visual belum otomatis (tetap menunggu tangkapan layar).

### Irisan 19: Omzet bulanan di Ringkasan pemilik (selesai)
- Selesai: `GET /reports/monthly` (semua perangkat terautentikasi; perangkat laci melihat gerainya, HP pemilik semua gerai) menghitung di server 12 bulan tahun berjalan dari `transactions` per tanggal bisnis, void dan tahun lain tidak dihitung; tahun dan bulan berjalan mengikuti zona waktu gerai, jadi bulan berjalan bertambah otomatis tanpa pembaruan manual. Kartu "Omzet bulanan" di Ringkasan tablet (di bawah Metode pembayaran, seperti desain): batang maksimum 110 px, label juta rupiah satu desimal berkoma ("34,0"), bulan berjalan hijau tua, "Bulan berjalan: Rp…". Dimuat ulang tiap 60 detik; laporan terakhir disimpan di Dexie untuk offline. Tata letak Ringkasan: baris dua kolom `min-height:640px` dan tidak menyusut sesuai desain. Uji: shared (`formatJuta`), API (hitungan tangan dua gerai, void, tahun lalu, penambahan bulan berjalan, 401), unit batang, e2e kartu tampil.
- Keputusan kecil: desain menampilkan data contoh tetap untuk Jan sampai Nov; implementasi memakai data nyata dan 0,0 untuk bulan tanpa transaksi. Angka tablet hanya mencakup transaksi yang sudah tersinkron ke server (penjualan offline yang belum terkirim baru masuk setelah sinkron).

### Irisan 20: Kelola menu untuk pemilik (selesai)
- Selesai (server): `GET /menu` (daftar lengkap termasuk nonaktif) dan `POST /menu` (multipart: JSON + foto opsional; tambah atau ubah, idempoten dengan ID dari klien). Peran pemilik dicek di server dari pengguna yang dikirim perangkat (`X-Laci-User` / `actorId`; 403 untuk kasir/manajer). Satu transaksi basis data: produk, tautan pilihan (Ya = semua grup Ukuran/Gula/Tambahan, Tidak = tanpa grup), `change_log`, dan `audit_log` dengan ID dari klien (teks desain: "Menu ditambah: …", "Menu X diubah: nama … menjadi …, harga … menjadi …, kategori …, dinonaktifkan/ditampilkan kembali, foto diubah, pilihan tambahan diaktifkan/dimatikan", atau "tanpa perubahan"). Nonaktif = `active=false` (tidak dihapus; hilang dari snapshot kasir, tetap di daftar kelola). Nama unik tanpa membedakan huruf (409), batas paket 50 produk aktif (409). Foto: JPG/PNG dikenali dari byte awal (bukan nama/header), maksimal 2 MB (413/415), disimpan lewat `ObjectStorage` (`LocalObjectStorage` di folder `OBJECT_DIR`/`.data/objects`, `MemoryObjectStorage` untuk uji dan dev:mem), kunci `tenant/uuid.ext`, dilayani publik di `/media/…` dengan cache abadi; foto lama dihapus saat diganti, foto yatim dibersihkan bila simpan gagal. Migrasi `0006_kelola_menu.sql` (`photo_key`, indeks nama unik). Snapshot memuat `photoUrl`.
- Selesai (klien): menu "Menu" di navigasi hanya untuk peran pemilik (antara Ringkasan dan Audit), layar Kelola menu (judul, cari 280 px, chip kategori, tabel Foto/Nama/Kategori/Harga/Status/Ubah, "Menu tidak ditemukan…"), formulir 560 px (foto 96 px dengan Unggah/Hapus foto, nama, harga hanya angka, kategori, Ya/Tidak untuk pilihan dan tampil di Jual, galat, Batal/Simpan menu), toast "Menu disimpan.", subjudul Audit "…perubahan menu…". Setelah simpan: baris audit yang sama ditulis lokal (ID sama, tidak ganda saat pull nanti) dan snapshot langsung ditarik, jadi katalog kasir ikut berubah; layar Jual menampilkan foto pada tampilan dengan foto. Service worker menyimpan foto (CacheFirst `foto-menu`) dan foto diunduh di latar belakang setelah snapshot agar tampil offline. Edit hanya online; daftar terakhir tersimpan di Dexie untuk dilihat offline. Rute `/menu` dan `/media` ditambahkan ke proxy dev/preview (di produksi harus ikut diteruskan ke API). CLI provisioning tetap ada untuk seed.
- Uji: shared (teks audit persis desain), API 15 kasus (hak akses, tambah/ubah/nonaktif, idempotensi, harga lama transaksi lama tetap, nama ganda, validasi, foto JPG/PNG/GIF/2 MB/>2 MB, foto yatim, batas paket 50), unit klien (filter, validasi, foto, navigasi), komponen MenuScreen (5 kasus), e2e (kasir tanpa menu Menu; pemilik tambah berfoto, ubah harga, audit, katalog kasir 15 lalu 14).
- Keputusan kecil dan tambahan di luar desain (menunggu persetujuan, ARCHITECTURE 9.3): teks "Foto harus berformat JPG atau PNG." dan "Menu belum tersimpan. Pastikan perangkat online, lalu coba lagi." karena desain tidak punya teks untuk dua kegagalan itu. Server memercayai `actorId` dari perangkat terautentikasi (PIN diverifikasi di perangkat, sama dengan keputusan void); bila perangkat dicuri, pencuri dengan token + ID pemilik bisa mengubah menu. Peran manajer tidak melihat Menu (permintaan: hanya pemilik).
- Perbedaan desain lain yang ditemukan: prototipe menyimpan foto sebagai data URL di memori (tidak tahan muat ulang); implementasi memakai penyimpanan objek. Prototipe tidak menyimpan perubahan menu ke server dan tidak membatasi paket.
- Infrastruktur uji: port e2e kini dapat diganti (`E2E_API_PORT`, `E2E_WEB_PORT`, `E2E_DEV_PORT`; bawaan tetap 8787/4173/5173). Dengan `E2E_API_PORT=8801 E2E_WEB_PORT=4801 E2E_DEV_PORT=5801 pnpm e2e` seluruh 28 uji e2e lulus pada server baru (catatan e2e gagal di irisan 16/17 hanya karena server dev lama yang dipakai ulang).

### Irisan 15: Tarik data lintas perangkat (selesai)
- Selesai (server): `GET /sync/pull?since=<ms>` (hanya perangkat laci; HP pemilik 403) mengembalikan perubahan gerai perangkat: transaksi lengkap (item, modifier, pembayaran, status void), permintaan/keputusan void, shift, kas masuk/keluar, dan audit (hanya aksi yang dikenali klien; hanya dari perangkat gerai yang sama). Migrasi `0007_tarik_data.sql`: kolom `updated_at` (jam server, `clock_timestamp()`) pada transaksi, shift, kas, void_requests, diperbarui trigger saat baris berubah (void disetujui, tutup shift, keputusan void); penjaga hanya-tambah tetap berlaku. Halaman maksimal 1000 baris per jenis dengan `more` dan kursor yang berhenti di baris terakhir halaman penuh; tarikan pertama hanya 30 hari.
- Selesai (klien): `sync/pull.ts` dipanggil tiap putaran sinkron setelah push dan snapshot berhasil. Menerapkan idempoten per ID dalam satu transaksi Dexie: transaksi asing ditambah sebagai tersinkron, transaksi yang ada hanya berubah menjadi void (tidak pernah mundur), keputusan void hanya maju dari menunggu, shift lokal hanya ditutup, kas dan audit ditambah, penjualan di outbox tidak tersentuh. Kursor disimpan hanya setelah semua halaman sukses; tarikan berikutnya mundur 2 menit. Transaksi tersinkron lebih tua dari 30 hari dipangkas. Layar tidak berubah (tidak ada layar baru): Riwayat, Ringkasan tablet, daftar shift pemilik, Audit, dan keputusan void kini mencakup data dari perangkat lain di gerai yang sama. Shift terbuka di laci lain tidak memblokir laci ini (filter per laci di App).
- Uji: API 6 kasus dua tablet satu gerai (A menjual/kas/void, B menarik lengkap; keputusan void dari B sampai ke A; tutup shift; gerai lain terisolasi; HP 403; 30 hari; tarikan ulang idempoten), klien 8 kasus (penerapan, tidak mundur, outbox aman, halaman, kegagalan di tengah, dilewati untuk HP, pangkas), e2e (data lokal dihapus lalu Riwayat dan Audit pulih dari server).
- Perubahan infrastruktur uji: `POST /__dev/reset` di server dev:mem mengosongkan data fakta; `activateDevice` (perangkat laci) memanggilnya, sebab perangkat yang baru diaktifkan kini menarik data server (juga menghilangkan keanehan nomor struk "#3"). Seluruh 29 e2e lulus di server baru.
- Batasan yang diketahui: label struk transaksi dari laci lain memakai kode laci perangkat ini (hanya relevan bila gerai punya lebih dari satu laci, paket Usaha ke atas); log audit yang ditarik mencakup semua pengguna gerai itu (tersimpan di perangkat, tidak ditampilkan ke kasir); `change_log` tidak dipakai untuk fakta.

## Irisan 21: otentikasi sisi server untuk tindakan pemilik

- PIN pemilik/manajer diverifikasi server (`POST /auth/pin`, argon2id lewat `@node-rs/argon2`, kolom `users.pin_secret`, migrasi 0008). Penghitung kesalahan dan kunci (5 salah → 5 menit) ada di server dan berlaku lintas perangkat; baris pengguna dikunci selama pemeriksaan. Pengguna lama ditingkatkan otomatis saat PIN pertama kali benar. `/auth/pin` dibatasi laju per perangkat.
- Verifikasi sukses menerbitkan token bukti (acak 256 bit, hanya hash disimpan di `auth_tokens` dengan RLS, terikat satu perangkat, 30 menit sejak pemakaian terakhir, maksimal 8 jam, dicabut saat keluar). Peran dibaca dari basis data tiap pemakaian.
- Wajib token (header `X-Laci-Auth`): `POST /void/decide` (menggantikan `void.decide` lewat outbox, yang kini selalu ditolak `owner_proof_required`), `/menu` GET/POST (pemilik saja; `actorId` dan `X-Laci-User` dihapus), `/reports/owner` dan `/reports/monthly` (pemilik atau manajer). Tanpa token 401 `session_expired`; token kasir 403.
- Snapshot tidak lagi mengirim hash PIN pemilik/manajer. Kasir tetap login offline dengan PBKDF2 lokal.
- Klien: token hanya di memori (`sync/ownerSession.ts`); masuk pemilik online saja; 401 `session_expired` mengembalikan ke layar masuk; keputusan void menulis status dan audit lokal setelah server menerima. Proksi Vite dan denylist service worker ditambah `/auth` dan `/void`.
- Tes: 12 tes baru `auth.test.ts` (argon2id, kunci, kedaluwarsa, perpanjangan, batas 8 jam, token lintas perangkat, peran diturunkan, tanpa token 401, token kasir 403, manajer, laju) plus penyesuaian tes void/menu/laporan/pull dan tes klien. `pnpm check` hijau; e2e 30 lulus (satu worker, port alternatif).
- **Teks baru (disetujui)**: "Masuk sebagai pemilik memerlukan koneksi internet." dan "Sesi pemilik berakhir. Masuk kembali dengan PIN." Dicatat di ARCHITECTURE 9.3.
- **Disetujui pemilik produk**: teks "Masuk sebagai pemilik memerlukan koneksi internet." juga dipakai sebagai toast bila Setujui/Tolak void dikirim tanpa koneksi. Dicatat di ARCHITECTURE 9.3.
- Catatan: `X-Laci-Auth` dikirim dari klien yang sama di semua panggilan, jadi bukti PIN pemilik ikut ke endpoint yang tidak memerlukannya (tidak berbahaya; server mengabaikannya).

## Penguncian PIN dengan hitung mundur

- Setelah 5 PIN salah, layar masuk tablet menampilkan "Terlalu banyak percobaan. Coba lagi dalam MM:SS." (mulai 05:00, turun tiap detik), semua tombol PIN nonaktif, dan pulih otomatis saat nol. Kasir: akhir kunci dari penyimpanan lokal. Pemilik/manajer: server mengirim `retryAfterSec` pada respons 423 `/auth/pin` (dihitung dari `locked_until`), klien menghitung akhir kunci dari nilai itu, sehingga hitung mundur mengikuti server dan lintas perangkat.
- Desain terbaru (Main dan Owner) disalin ke `docs/design`; ARCHITECTURE 9.3 diperbarui. Tes: API (retryAfterSec), klien (`countdown`, hasil `locked` dengan `until`), e2e kunci (teks, tombol nonaktif, ketukan paksa diabaikan). `pnpm check` hijau; e2e 30 lulus (satu worker, port 8801/4801/5801).
- **Belum dikerjakan (perlu persetujuan)**: Owner.dc.html terbaru menambah kartu "Void menunggu persetujuan", tombol simulasi Online/Offline, dan lembar "Masukkan PIN pemilik" (dengan kunci hitung mundur yang sama) di HP pemilik. Layar HP pemilik yang ada (`features/owner`) belum memilikinya; keputusan void pemilik kini lewat Riwayat tablet. Lembar itu butuh irisan baru, jadi hitung mundur untuk lembar tersebut belum ada.

## Irisan 22: HP pemilik (void menunggu persetujuan, lembar PIN pemilik)

Rencana (ditulis sebelum pengerjaan, disetujui pengguna tanpa menunggu):
1. Server: `GET /reports/owner` memuat `voids` (menggantikan `pendingVoids`): semua permintaan void yang menunggu lintas gerai ditambah yang diputuskan 24 jam terakhir, lengkap dengan label struk, gerai, zona waktu, kasir, metode, total, daftar item (`2× Nasi Goreng, ...`), alasan, status, dan jam keputusan. `POST /void/decide` dari perangkat pemilik boleh memutuskan void di gerai mana pun (perangkat laci tetap hanya gerainya). Respons 401 `bad_pin` membawa `triesLeft`; 423 sudah membawa `retryAfterSec`.
2. Klien: `OwnerScreen` mendapat indikator Online/Offline sungguhan (`useConnectivity`), kartu void dengan lencana, lembar "Masukkan PIN pemilik" (PIN diverifikasi `POST /auth/pin`, lalu `POST /void/decide`), penguncian hitung mundur MM:SS dari `retryAfterSec`, toast offline. Peringatan "void menunggu tinjauan" dihapus dari "Perlu tindak lanjut" (desain terbaru).
3. Tes: unit (tampilan, hitung mundur), API (daftar void lintas gerai, keputusan lintas gerai, triesLeft), e2e di 390 px (kartu, setujui, tolak, PIN salah, kunci, offline).
4. Teks baru di luar desain dicatat di ARCHITECTURE 9.3 sebagai menunggu persetujuan.

Hasil irisan 22 (selesai):
- Server: `GET /reports/owner` memuat `voids` (menunggu + diputuskan 24 jam terakhir; label struk, gerai, zona waktu, kasir, metode, total, item, alasan, status, jam keputusan) menggantikan `pendingVoids`; `POST /void/decide` dari perangkat pemilik berlaku lintas gerai (perangkat laci tetap hanya gerainya); 401 `bad_pin` membawa `triesLeft`. Rute dev `POST /__dev/unlock` untuk uji e2e.
- Klien: `OwnerScreen` dengan pil Online/Offline sungguhan, bagian "Void menunggu persetujuan" (lencana, kartu, status keputusan, teks panjang turun baris), lembar "Masukkan PIN pemilik" (`/auth/pin` lalu `/void/decide`, "PIN salah. Sisa percobaan N.", penguncian MM:SS dari `retryAfterSec`, tombol nonaktif, pulih otomatis), toast offline tanpa membuka lembar. Peringatan "void menunggu tinjauan" dihapus dari "Perlu tindak lanjut" (desain terbaru). `PinPad` mendapat varian `fluid`.
- Tes: unit ownerView (kartu, status, teks lembar), API (daftar void lintas gerai, keputusan lintas gerai, laci lain 404, `triesLeft`), e2e 390 px (kartu, panjang teks tanpa melebar, salah lalu benar, Setujui, Tolak, status bertahan setelah muat ulang, offline, kunci). `pnpm check` hijau; e2e 33 lulus.
- Uji e2e `jual.spec.ts:17` yang bergantung jam (setelah 15:00 ada baris audit "Login di luar jadwal") kini menerima 2 atau 3 baris. Indikator Online/Offline sungguhan dan kartu keputusan 24 jam disetujui pemilik produk (ARCHITECTURE 9.3).
- Batasan: urutan item di kartu mengikuti nama (tabel item tidak punya kolom urutan), bukan urutan struk.

## Perbaikan dari uji manual di HP (tiga masalah)

1. **Keypad login tidak rata.** Penyebab: panel PIN berlebar tetap 300 px dan `shrink-0` di dalam kartu `flex-wrap`; saat kartu menyempit (< 600 px) panel turun ke baris sendiri tetap 300 px, menempel kiri, sisanya kosong. Perbaikan: kartu menjadi `@container`; panel selebar kartu saat menumpuk dan 300 px bila sebaris (batas 600 px isi kartu); garis pemisah daftar hanya saat sebaris. Uji e2e `login-layout.spec.ts` di 320, 360, 390, 600, 768, 1024 px (panel selebar kartu, keypad terpusat, tidak terpotong, tanpa geser horizontal); gagal di 320-600 px sebelum perbaikan.
2. **Sesi hilang.** Penyebab: pengguna masuk hanya disimpan di state React (`SessionProvider`), sehingga muat ulang halaman menghapusnya. Mengganti mode desktop/mobile di Chrome Android memuat ulang halaman (begitu juga pembaruan PWA otomatis, `registerType: autoUpdate`). Perubahan lebar layar saja **tidak** mengeluarkan siapa pun: terbukti oleh uji (kasir dan pemilik) yang lulus sebelum perbaikan. Perbaikan: `sessionStore.ts` menyimpan ID kasir dan layar, dipulihkan saat dibuka bila kasir aktif dan shift berjalan di laci ini; pemilik/manajer tidak pernah disimpan (muat ulang meminta PIN lagi, disengaja). Uji unit `sessionStore.test.ts` dan e2e `session.spec.ts` (lebar berubah, muat ulang, keluar manual, tanpa shift, pemilik). Uji `jual.spec.ts` offline disesuaikan: setelah muat ulang kasir tidak perlu login lagi. Dicatat di ARCHITECTURE 9.3 (diminta pemilik produk).
3. **Notifikasi baru muncul setelah beberapa kali login.** Tidak ada notifikasi push atau API `Notification` di aplikasi; yang ada hanya toast (18 titik pemicu) dan kartu void di HP pemilik. Per jalur:
   - *Toast*: dipicu langsung oleh aksi (tanpa polling atau sinkron), tampil 4,5 detik, tidak ada balapan saat login pertama. Satu cacat nyata ditemukan dan diperbaiki: di layar sempit toast `fixed left-1/2` diperas menjadi setengah lebar layar (195 px dari 390 px) sehingga teks panjang terlipat 3-4 baris; kini selebar teks sampai lebar layar dikurangi 32 px (uji e2e `toast.spec.ts` gagal sebelumnya).
   - *Void dari kasir ke pemilik* (yang dijanjikan teks "diteruskan ke pemilik beserta notifikasi"): tidak ada push; pemilik melihatnya sebagai kartu. Rantainya: permintaan masuk antrean tablet lalu menunggu timer sinkron 15 detik (tidak dipicu segera: **salah, diperbaiki** dengan `kickSync()` setelah pengajuan; uji `void.test.ts`), lalu HP pemilik hanya memuat laporan saat layar dibuka dan tiap 60 detik. Inilah yang paling mungkin terlihat sebagai "muncul setelah login berkali-kali": tiap masuk ulang memicu muat baru. Diperbaiki sebagian: HP pemilik kini juga menyegarkan saat koneksi pulih atau aplikasi kembali terlihat (uji e2e di `owner.spec.ts`). Interval polling 60 detik tidak diubah (menunggu keputusan).
   - *Keputusan void ke kasir*: tidak ada toast atau notifikasi; status berubah di Riwayat lewat tarik data (timer 15 detik). Sesuai desain saat ini, tidak diubah.
   - *Di luar aplikasi*: pemasangan PWA atau penyimpanan permanen (`navigator.storage.persist()`) dapat memunculkan bilah/pesan milik Chrome setelah beberapa kunjungan; ini belum terverifikasi dan bukan kode kami.
   - **Menunggu keputusan pengguna**: (a) notifikasi push sungguhan ke HP pemilik saat ada void baru (butuh Web Push, izin notifikasi, dan HTTPS; belum ada di desain), (b) interval polling HP pemilik, (c) toast untuk kasir saat void diputuskan, (d) notifikasi mana yang dilihat di HP (tangkapan layar membantu).

## Irisan 23: notifikasi push void baru ke HP pemilik/manajer

Rencana disetujui pengguna (teks, penerima pemilik dan manajer, uji manual lewat kabel USB, interval polling tetap 60 detik, kasir tanpa toast keputusan).
- **Server**: migrasi `0009_notifikasi_push.sql` (`push_subscriptions`, RLS per tenant, satu per perangkat+pengguna, alamat unik per tenant). `GET /push/key`, `POST` dan `DELETE /push/subscribe`: hanya perangkat jenis pemilik dengan bukti PIN pemilik/manajer (kasir 403, tablet kasir 403, tanpa bukti 401). Alamat langganan divalidasi: HTTPS, tanpa kredensial/port aneh, hanya layanan push peramban (FCM, Mozilla, Apple, Windows), jadi server tidak dapat dipaksa mengirim ke alamat sembarang. Pengirim `web-push` (VAPID + enkripsi aes128gcm); kunci dari `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (buat dengan `pnpm --filter @laci/api vapid`; tanpa itu fitur mati dan rute `/push` menjawab 404).
- **Pemicu**: hanya `void.request` yang benar-benar baru (bukan duplikat mutasi atau permintaan ganda), dikirim setelah transaksi dikomit dan tidak ditunggu; kegagalan pengirim tidak memengaruhi sinkron. Isi dibuat server dari data tersimpan. Anti-banjir: satu kiriman per gerai per 10 detik (`topic` Web Push menggabungkan pesan; permintaan yang jatuh dalam jendela itu tidak memicu pesan sendiri, tetapi jumlah menunggu muncul di pesan berikutnya dan di kartu). Penerima: pemilik dan manajer aktif dengan perangkat tidak dicabut, hanya di tenant yang sama. Langganan dihapus saat keluar, saat dijawab 404/410, dan diganti saat mendaftar ulang.
- **Klien**: `sw-notif.js` (importScripts di service worker; hanya teks dari server dipangkas, tanpa aksi, ketukan hanya membuka "/"), `sync/pushClient.ts`, baris pengaturan di `OwnerScreen`, mendaftar ulang senyap saat izin sudah ada. Berkas statis tidak boleh bernama diawali rute proksi: proksi `/push` sempat menangkap `/push-sw.js` (uji `proxyPaths.test.ts` kini menjaganya). **Produksi**: proxy/reverse proxy meneruskan `/push` ke API; Web Push hanya jalan di HTTPS (atau localhost). Push tidak aktif di server dev Vite (`pnpm dev:web`) karena service worker hanya ada di build; uji manual memakai build + `vite preview`.
- **Rute `/__dev/*`**: dipindah ke `devRoutes.ts`, hanya dipasang `dev-mem` (tidak pernah oleh `createApp`/`server.ts`); menolak dibuat bila `NODE_ENV=production`; hanya menerima soket loopback, Host `localhost`/`127.0.0.1`/`[::1]` (menahan DNS rebinding), dan tanpa `X-Forwarded-For`/`Forwarded`. Proksi Vite (dev dan preview) tidak lagi meneruskan `/__dev`, sehingga tidak terjangkau lewat `--host` (sebelumnya terjangkau dari jaringan lewat proksi: dibuat kebocoran yang kini tertutup).
- **Tes**: API `notify.test.ts` (9: validasi alamat, otorisasi, isi minim, tanpa ganda, anti-banjir, perangkat dicabut, nonaktif, keluar, tenant lain, 410, galat pengirim, tanpa konfigurasi), `devRoutes.test.ts` (6), klien `pushClient.test.ts` dan `proxyPaths.test.ts`, e2e `push.spec.ts` (4, termasuk service worker nyata lewat CDP) dan `devroutes.spec.ts` (3). Pengiriman nyata lewat FCM tidak dapat diuji otomatis: lihat UJI-MANUAL "Uji notifikasi push (kabel USB)".
- Batasan: iPhone hanya jika PWA dipasang ke layar utama (iOS 16.4+); `pnpm dev:api:mem` membuat kunci VAPID baru tiap mulai (langganan lama diganti otomatis saat HP membuka aplikasi lagi).

## Irisan 24: Kelola pengguna (pemilik)

Rencana (ditulis sebelum pengerjaan; dikerjakan tanpa menunggu persetujuan atas permintaan pengguna):
1. Shared: `users.ts` (skema permintaan/balasan, teks desain `USER_TEXT`, jadwal Pagi/Siang/Khusus, PIN lemah, `userChanges`), aksi audit `user_create`, `user_update`, `pin_unlock`.
2. Server: `POST /users`, `PUT /users/:id`, `POST /users/:id/unlock`, hanya pemilik dengan bukti PIN (irisan 21). PIN di-hash argon2id (`pin_secret`) dan PBKDF2 (login offline kasir), tidak pernah dikirim balik. Pengguna tidak dihapus; nonaktif ditolak bila shift berjalan; nama unik; PIN lemah ditolak; audit tanpa PIN dalam satu transaksi.
3. Klien: layar "Pengguna" (nav hanya pemilik), daftar dari data lokal (Aktif, Nonaktif, PIN terkunci dengan hitung mundur), dialog tambah/ubah, "Buka kunci". Tulis hanya online; perubahan sampai ke perangkat lain lewat refresh snapshot tiap putaran sinkron.
4. Tes: unit (validasi, jadwal, perubahan), API, e2e. Teks baru di luar desain masuk ARCHITECTURE 9.3 sebagai menunggu persetujuan.

Hasil: selesai. `pnpm check` hijau (shared 27, web 121, api 114 lulus/1 dilewati), lint bersih, e2e 56 lulus (satu worker, port 8801/4801/5801); `e2e/pengguna.spec.ts` 5 uji baru, `apps/api/src/users.test.ts` 11 uji (otorisasi, argon2id, tanpa PIN di balasan dan audit, PIN lemah, nama ganda, shift berjalan, snapshot, tenant lain).

Keputusan yang perlu dilaporkan (tidak diubah diam-diam):
1. Kunci PIN kasir tetap lokal per perangkat. Status "PIN terkunci · MM:SS" dan tombol "Buka kunci" hanya menunjukkan kunci di perangkat yang sedang dipakai pemilik. Buka kunci mencatat `pin_unlocked_at` di server (jam server) dan perangkat lain menerimanya lewat snapshot tiap putaran sinkron (maks. sekitar 15 detik bila online); perangkat yang offline tetap terkunci sampai tersambung. Kunci di tablet lain tidak terlihat dari tablet pemilik.
2. Selisih jam: kunci lokal dibatalkan bila `pin_unlocked_at` (jam server) lebih baru dari `lockedAt` (jam perangkat). Jam perangkat yang tertinggal jauh dari server bisa membuat kunci baru tampak lebih baru dari buka kunci.
3. Kunci pemilik dan manajer berada di server; "Buka kunci" juga membersihkannya, tetapi daftar tidak menampilkannya karena perangkat tidak mengetahuinya.
4. Baris manajer (peran dicadangkan tanpa UI) diberi keterangan "Manajer" dan jadwal "-"; tercatat sebagai usulan di ARCHITECTURE 9.3.
5. Penyimpanan hanya online: kegagalan apa pun (offline, 5xx, kode tak dikenal) memakai teks desain "Pengguna belum tersimpan. Pastikan perangkat online, lalu coba lagi.".

## Menunggu pengguna
- Dua teks formulir menu ("Foto harus berformat JPG atau PNG." dan "Menu belum tersimpan. Pastikan perangkat online, lalu coba lagi.") sudah disetujui pemilik produk; tidak ada tambahan di luar desain yang menunggu persetujuan.
- Perbedaan desain yang perlu dilaporkan: catatan kaki "Data contoh untuk prototipe." tidak ditampilkan di Owner (irisan 13); prototipe menu menyimpan foto sebagai data URL di memori dan data bulanan contoh tetap (implementasi memakai penyimpanan objek dan data server); peran manajer tidak melihat menu Menu (permintaan: hanya pemilik) padahal navigasi Ringkasan dan Audit tetap untuk manajer. Titik ganda catatan tutup shift dan teks dialog void sudah diperbaiki di desain dan diterapkan.
- (Selesai di irisan 21) Keamanan menu dan keputusan void kini memakai bukti PIN pemilik yang diverifikasi server.
- Produksi: proxy/reverse proxy harus meneruskan `/menu`, `/media`, `/reports`, `/sync`, `/auth`, `/void` ke API; penyimpanan objek lokal (`OBJECT_DIR`) perlu diganti S3/R2 atau volume persisten sebelum pilot.
- Akun hosting staging; printer thermal 58 mm; HP RAM 3 GB; tangkapan layar desain untuk verifikasi visual (uji tampilan baris Riwayat memakai jsdom, belum mengukur tata letak nyata).
- Server dev lama (sejak 12:01) sudah dihentikan atas persetujuan pengguna; `pnpm e2e` di port bawaan kini memakai server baru. Port alternatif tetap tersedia lewat `E2E_API_PORT`, `E2E_WEB_PORT`, `E2E_DEV_PORT`.

## Tindak lanjut irisan 24 (keputusan pemilik produk)

Keputusan disetujui: (1) kunci PIN kasir tetap lokal per perangkat, (2) selisih jam diperbaiki bila mudah, (3) kunci pemilik dan manajer tetap di server, (4) baris Manajer dengan jadwal "-" tercatat sebagai usulan di 9.3.

- Selisih jam: snapshot kini memuat `serverNow`; `applySnapshot` menyimpan selisih (jam server dikurangi jam perangkat) di `features/login/clock.ts` dan `isLocked` membandingkan waktu buka kunci server dengan `lockedAt` yang digeser selisih itu. Utang kecil: selisih hanya di memori, jadi setelah muat ulang tanpa koneksi sampai snapshot pertama selisih dianggap nol (perilaku lama).
- Panduan uji manual layar Pengguna ditambahkan di `docs/UJI-MANUAL.md`.

## Irisan 26: Penyimpanan foto S3-kompatibel

Selesai: `apps/api/src/storage/s3.ts` (`S3ObjectStorage` dengan tanda tangan AWS SigV4 buatan sendiri tanpa SDK, diuji terhadap contoh resmi AWS), `storage/factory.ts` (`createStorage(env)`: `STORAGE_DRIVER` kosong/`local` tetap bawaan, `s3` butuh bucket dan kunci, konfigurasi kurang gagal saat start), `server.ts` memakainya. Tes dengan tiruan S3 (`storage/s3.test.ts`), tanpa akun asli. Batas JPG/PNG 2 MB dan audit menu tidak disentuh (ada di `modules/menu.ts`, bekerja lewat antarmuka `ObjectStorage`).
Belum diuji: akun R2/S3 sungguhan (menunggu kredensial).

## Irisan 27: Pengerasan keamanan

Tinjauan semua rute (/users, /push, /auth, /void, /menu, /media, /reports, /sync, /payments, /devices, /ops). Temuan dan tindakan:
- Validasi input: semua rute memakai skema zod; `/sync/push` maksimal 100 mutasi. Ditambah batas isi permintaan global 3 MB (413 `payload_too_large`), tes `hardening.test.ts`.
- Otorisasi per peran: rute pemilik menolak tanpa bukti PIN (401) dan token kasir (403); peran tidak dapat dipalsukan lewat isi permintaan. Tes untuk /users, /menu, /void/decide, /reports.
- Isolasi tenant (RLS): tes baru membuktikan tenant lain tidak melihat baris di 8 tabel, tidak dapat mengubah pengguna tenant lain, dan INSERT lintas tenant ditolak.
- Pembatasan laju: batas umum per perangkat (1.200/menit) dan PIN (30/menit) sudah ada; ditambah batas tulis pemilik 120/menit per perangkat untuk /users, /menu, /void/decide, /push/subscribe (429 + Retry-After).
- Header keamanan API: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'; frame-ancestors 'none'`, HSTS di produksi. Caddy menambah CSP untuk PWA (irisan 25).
- CORS: produksi hanya asal di `CORS_ORIGIN` (dipisah koma), tanpa itu tidak ada asal yang diizinkan (sebelumnya `*` bila kosong); pengembangan tetap terbuka.
- Log: galat tak terduga dicatat tanpa isi permintaan (`http.error` berisi metode, jalur, nama galat), jawaban 500 generik; tes memastikan PIN, token, dan hash tidak ada di log pada alur PIN dan pengguna.
- Log audit hanya-tambah: sudah ada pemicu UPDATE/DELETE; migrasi 0010 mencabut hak UPDATE/DELETE/TRUNCATE dari peran aplikasi dan menambah pemicu TRUNCATE. Tes: peran aplikasi ditolak (permission denied), pemilik skema ditolak pemicu.
- `pnpm audit` (21 temuan, semuanya butuh lompatan versi mayor, dan versi dalam rentang sudah terbaru): (a) vitest/vite/esbuild/tinypool/glob/minimatch hanya alat uji dan build, tidak berjalan di produksi; (b) `@hono/node-server` serveStatic (tidak dipakai di sini); (c) zod 3.25 "memori habis pada koleksi besar" (perbaikan di zod 4): dimitigasi batas isi 3 MB dan `max(100)` pada mutasi. Tidak diperbarui otomatis karena semua mayor dan berisiko merusak tanpa pengawasan; utang: naikkan vitest 4 / vite 6+ / zod 4 / node-server 2 pada irisan tersendiri.

## Irisan 28: Stabilisasi dan penghematan sumber daya tes

Penyebab dua tes web yang kehabisan waktu: hash PIN (PBKDF2 120.000 putaran) dan PGlite lambat saat `pnpm test` menjalankan tiga paket paralel di CPU yang sedang sibuk, dengan batas bawaan 5 detik. Perbaikan tanpa mengurangi cakupan: batas waktu tes 20-60 dtk (web, api, shared), proses uji dibatasi 3 per paket (`apps/web/vite.config.ts`, `apps/api/vitest.config.ts`), dan `pnpm test`/`build` dijalankan berurutan antarpaket, typecheck 2 paralel. Hasil: `pnpm test` 13,7 dtk menjadi 19,4 dtk (sedikit lebih lama, puncak memori lebih rendah dan tidak lagi gagal karena beban); semua 278 tes tetap berjalan. Cara tes hemat dicatat di `docs/UJI-MANUAL.md`. Ditemukan dan diperbaiki satu tes lain yang acak (`engine.test.ts`: dua gerakan kas pada milidetik yang sama urutannya tidak tentu; kini tidak bergantung urutan). E2E tidak diubah (sudah satu worker); karena irisan ini hanya konfigurasi tes, e2e penuh tidak diulang.

## Cadangan dan pemulihan (butir 6)

Dilewati: tidak ada `psql`, `pg_dump`, atau PostgreSQL di laptop (`which` kosong, tanpa Docker). Skrip `infra/backup.sh` dan `infra/restore-check.sh` tetap siap dan prosedurnya ada di `docs/DEPLOY.md`; masih menunggu PostgreSQL nyata (staging atau Docker). `.gitignore` kini juga mengabaikan `backups/` dan `*.dump`.

## Audit kesiapan publik repo (butir 7)

- Pemindaian berkas dan riwayat (41 commit): tidak ada kunci privat, token, sandi, atau berkas `.env`/`.pem` yang pernah masuk. Satu-satunya yang mirip adalah kunci contoh resmi AWS (`AKIAIOSFODNN7EXAMPLE`) di tes SigV4, yang memang kunci dokumentasi publik. PIN data contoh (1111/2222/9999) ada di kode pengembangan; CLI `seed` menolak jalan di produksi.
- `.gitignore` benar (`.env`, `.env.*` kecuali `.env.example`, `.data/`, `dist/`, `backups/`, `*.dump`).
- **Perlu keputusan pemilik sebelum repo dibuat publik:** semua commit memakai alamat email Gmail pribadi sebagai penulis (terlihat publik di riwayat). Opsi: pakai alamat noreply GitHub untuk commit berikutnya (`git config user.email`); menulis ulang riwayat butuh force push dan tidak saya lakukan.
- Lisensi: belum dipilih; README mencatat bahwa ini menunggu keputusan pemilik. `README.md` dan `SECURITY.md` ditulis.

## Ringkasan akhir sesi otomatis

Selesai: layar Pengguna disempurnakan (jam server untuk kunci PIN, panduan uji manual); irisan 25 (penerapan), 26 (penyimpanan S3), 27 (pengerasan keamanan), 28 (stabilisasi tes); audit publik dan README/SECURITY.
Dilewati: uji build Docker/Caddy (tidak ada Docker/Caddy), cadangan dan pemulihan sungguhan (tidak ada PostgreSQL), uji S3/R2 sungguhan (tanpa akun), e2e ulang setelah irisan 28 (hanya konfigurasi tes).
Menunggu pemilik: lisensi, email penulis commit, kenaikan dependensi mayor (vitest 4, vite 6+, zod 4, node-server 2), staging nyata.
Hasil terakhir: `pnpm check` hijau (shared 27, web 122, api 129 lulus/1 dilewati); e2e terakhir penuh (setelah irisan 27) 56 lulus.

## Keputusan otomatis

- E2E dikeluarkan dari CI GitHub (sesuai permintaan: hanya lint, `pnpm check`, tes unit). Alasan: tanpa rahasia dan hemat menit; e2e tetap dijalankan lokal tiap irisan.
- Wadah API menjalankan TypeScript lewat `tsx` (seperti `pnpm start`) alih-alih mengompilasi. Alasan: `build` API hanya mengecek tipe; paling kecil risikonya dan mudah dibatalkan.
- Tanda tangan SigV4 ditulis sendiri (±40 baris) alih-alih memasang `@aws-sdk/client-s3`. Alasan: menghindari puluhan paket dan permukaan serangan rantai pasok; diuji dengan vektor resmi AWS dan mudah diganti SDK nanti karena antarmuka `ObjectStorage` tetap.
- Dependensi dengan perbaikan hanya di versi mayor (vitest, vite, zod, @hono/node-server) tidak dinaikkan tanpa pengawasan. Alasan: mayor bisa merusak build dan tes; mudah dikerjakan nanti, dan eksposur runtime dimitigasi (lihat irisan 27).
- CORS produksi tanpa `CORS_ORIGIN` kini menolak semua asal lain (bukan `*`). Alasan: aman secara bawaan; PWA satu domain lewat Caddy tidak butuh CORS, mudah dibatalkan dengan mengisi `CORS_ORIGIN`.
- `docker compose up -d` bawaan tetap hanya menyalakan Postgres (aplikasi di profil `app`). Alasan: tidak mengubah perintah di CLAUDE.md.

(Dicatat selama pengerjaan tanpa pemilik produk di tempat; tiap butir: keputusan dan alasan.)

## Irisan 25: Penerapan produksi

Selesai: `infra/Dockerfile.api`, `infra/Dockerfile.web` (build PWA lalu Caddy), `infra/Caddyfile` (HSTS, CSP, nosniff; meneruskan /devices /sync /health /payments /reports /menu /media /auth /void /push /users; `/ops` dan `/__dev` tidak), `infra/docker-compose.yml` (db saja secara bawaan; profil `app` menambah migrate, api, web), `infra/docker-compose.prod.yml`, `.env.example`, `.dockerignore`, `docs/DEPLOY.md`, dan CI yang hanya menjalankan `pnpm check` tanpa rahasia (e2e dikeluarkan dari CI).
Dilewati: build image, `caddy validate`, dan jalan di server (tidak ada Docker/Caddy di laptop). Yang diperiksa: sintaks YAML, pemasangan pnpm dari manifes saja di luar Docker, `.env.example` tidak diabaikan git.
Catatan: pemasangan memakai `--config.strict-dep-builds=false` karena pnpm menolak skrip build esbuild yang belum disetujui.

## Sesi otomatis 2 (daftar 11 tugas; checkpoint per tugas)

- Tugas 0 selesai: `docs/UJI-MALAM.md` (daftar periksa uji malam dengan kolom Lulus/Gagal).
- Tugas 1 selesai (zona waktu dan uang): server sudah memakai zona gerai (`outlets.timezone`, `business_date` dihitung dengan `businessDate(...)`; laporan hari ini/7 hari/bulanan memakai `AT TIME ZONE`). Ditemukan satu sisa: kartu "Omzet bulanan" memakai jam perangkat untuk tahun/bulan awal; kini memakai zona gerai. Tes baru: `packages/shared/src/properti.test.ts` (12 tes berbasis properti dengan pembangkit acak sendiri, fast-check tidak terpasang: total, diskon persen, pembulatan, kembalian, format rupiah, ringkasan shift, tanggal bisnis WITA), `summary.test.ts` (23:30/00:30 WITA, jumlah per jam = omzet = jumlah metode), `monthly.test.ts` (batas bulan dan tahun 23:30/00:30 WITA, jumlah laporan = transaksi non-void). Commit: lihat git log "Tugas 1".
