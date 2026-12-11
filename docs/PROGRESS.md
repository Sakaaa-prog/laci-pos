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

## Menunggu pengguna
- Setujui atau tolak tambahan di luar desain: toast gagal cetak "Struk belum tercetak..." (ARCHITECTURE 9.3, status menunggu persetujuan).
- Perbedaan desain yang perlu dilaporkan: titik ganda pada catatan layar masuk saat selisih nol (irisan 7); teks dialog void "menghapus riwayat transaksi" padahal perilakunya void (9.4); catatan kaki "Data contoh untuk prototipe." tidak ditampilkan di Owner (irisan 13).
- Akun hosting staging; printer thermal 58 mm; HP RAM 3 GB; tangkapan layar desain untuk verifikasi visual.
- Celah fungsional yang diketahui: tarik data lintas perangkat (pull) belum ada; pemilik hanya melihat transaksi/audit/keputusan void di perangkat ini, sedangkan layar Owner (HP) dihitung server. Keputusan void di tablet berjalan lewat sinkron push, tetapi tablet kasir tidak menerima keputusan yang dibuat di perangkat lain.
