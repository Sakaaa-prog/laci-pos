# Arsitektur Laci

Status: disetujui sebagian (keputusan putaran 1 sampai 3) · 11 Des 2026
Rujukan: [PRD.md](./PRD.md), [design/Main.dc.html](./design/Main.dc.html), [design/Owner.dc.html](./design/Owner.dc.html)

Dokumen ini menetapkan stack, skema database, strategi sinkronisasi offline, struktur folder, dan urutan pengerjaan Laci v1. Belum ada kode aplikasi.

**Aturan desain.** Kedua berkas desain adalah acuan mutlak untuk tampilan dan alur UI: tata letak, teks Bahasa Indonesia, warna, ukuran, dan perilaku interaksi diikuti persis. Tidak ada layar atau fitur yang ditambah, dihapus, atau diubah di luar desain. Bila PRD dan desain berbeda, desain menang; perbedaannya dicatat di [bagian 9](#9-perbedaan-prd-dan-desain) dan harus dilaporkan kepada pemilik produk.

**Cara kerja.** Satu orang bersama Claude Code. Tidak ada estimasi waktu; yang mengikat adalah urutan irisan dan kriteria selesainya.

## 1. Keputusan yang terkunci

### Putaran 1

| # | Keputusan |
| --- | --- |
| 1 | Utang dihapus dari v1. Metode bayar: tunai, QRIS, debit, transfer. Pelanggan dan piutang tidak dibangun. |
| 2 | Stok keluar dari daftar paket dan dari v1. |
| 3 | (Dicabut sesi otonom 3) Tidak ada paket atau batas pemakaian: Laci dijual sekali jadi. |
| 4 | Satu laci terikat ke satu perangkat. |
| 5 | Printer: spike dengan printer thermal Bluetooth 58 mm ESC/POS yang umum. Keputusan cangkang Android diambil dari uji perangkat nyata. |
| 6 | Penyedia QRIS dan langganan belum dipilih. Antarmuka penyedia pembayaran dibuat bisa diganti, dengan mock lebih dulu. |
| 7 | Segmen pertama: kedai kopi. |
| 8 | Edit master data (produk, harga) cukup saat online. Transaksi tetap bisa offline penuh. |
| 9 | Transaksi ditahan hanya lokal di perangkat. |
| 10 | Server di Asia Tenggara terdekat, tier murah selama pengembangan. Tinjauan UU PDP sebelum rilis publik. |
| 11 | iOS tidak didukung untuk kasir offline di v1. |
| 12 | Pengerjaan oleh satu orang bersama Claude Code. Estimasi minggu diabaikan. |
| 13 | Stack TypeScript, React, dan Hono disetujui. |

### Putaran 2

| # | Keputusan |
| --- | --- |
| 1 | CLI penyedia `pnpm admin` (dulu "provisioning") dipakai untuk pendaftaran, CRUD produk, kelola pengguna, dan aktivasi perangkat sampai desainnya ada. Tidak ada layar karangan. Irisan terkait berstatus "menunggu desain". |
| 2 | Aktivasi perangkat lewat tautan sekali pakai yang membuka aplikasi ke layar masuk. Tanpa layar baru, kedaluwarsa singkat, hanya bisa dipakai sekali. |
| 3 | Lebar tablet ke atas menampilkan ringkasan versi Main (satu gerai). Lebar HP menampilkan versi Owner (semua gerai). |
| 4 | Tampilan kasir v1 hanya untuk tablet (lebar minimal 768 px). Di bawah itu tampil: "Gunakan tablet atau layar yang lebih lebar untuk kasir." |
| 5 | Penguncian PIN: 5 kali salah berturut-turut mengunci akun 5 menit. Teks: "Terlalu banyak percobaan. Coba lagi dalam 5 menit." Pemilik dapat membuka kunci. |
| 6 | Struk dikirim ke WhatsApp sebagai teks lewat `wa.me`, tanpa halaman publik baru. |
| 7 | UI Riwayat dan Audit hanya menampilkan hari ini. Data lokal tetap disimpan 30 hari. Filter tanggal menunggu desain. |
| 8 | Antrean tahan dan keranjang dikosongkan saat login dan logout, persis desain. Dicatat sebagai risiko ([bagian 10](#10-risiko-dan-catatan)). |
| 9 | Nomor transaksi memakai awalan laci hanya bila gerai punya lebih dari satu laci. |
| 10 | Notifikasi push untuk void dijadwalkan di irisan 14 dan bersifat opsional. Cadangannya: status "Void menunggu persetujuan" di menu Riwayat, yang sudah ada di desain. |
| 11 | Tangkapan layar semua layar desain akan disediakan di `docs/design/screens/`. Sampai ada, kesesuaian visual berstatus "belum dapat diverifikasi otomatis". |
| 12 | Hosting di Singapura selama pengembangan; pindah ke Jakarta bila diperlukan setelah ada pelanggan. Anggaran sementara maksimal Rp500 ribu per bulan. |

### Putaran 3

| # | Keputusan |
| --- | --- |
| 1 | Dialog void memakai teks desain apa adanya, tetapi perilakunya void: transaksi tetap ada, berstatus Void, dan tampil di filter Void. Tidak ada penghapusan data. Dicatat sebagai perbedaan teks dan perilaku (9.2); pemilik produk akan merevisi teks di desain. |
| 2 | Persetujuan void memakai layar Main (menu Riwayat). Kartu Owner di HP tetap hanya peringatan. |
| 3 | v1 tidak punya tombol setujui di HP pemilik. Dicatat sebagai "menunggu desain": layar persetujuan void di Owner HP. |
| 4 | Grafik omzet per jam: dari jam 07 atau jam transaksi pertama (mana yang lebih awal) sampai jam berjalan. |
| 5 | (Gugur: tidak ada batas perangkat.) Satu laci tetap terikat ke satu perangkat; HP pemilik terpisah. |
| 6 | Peran Manajer tetap ada di enum skema, tanpa UI dan tanpa logika izin sampai ada desain. |

## 2. Gambaran sistem

```
┌────────────────────────── Perangkat kasir (tablet Android, PWA) ──────────────────────────┐
│  UI React ──► repositori ──► Dexie (IndexedDB)  ◄── pull (perubahan server)               │
│                                  │                                                         │
│                                  └──► outbox (mutasi tahan banting) ──► push idempoten     │
│  Service worker: app shell + font + aset, antrean tidak hilang saat aplikasi ditutup paksa │
│  PrinterTransport (ESC/POS) ──► printer Bluetooth 58 mm                                    │
└──────────────────────────────────────────┬─────────────────────────────────────────────────┘
                                           │ HTTPS
┌──────────────────────────────────────────▼─────────────────────────────────────────────────┐
│  API Hono (Node) ── modul: auth, sync, catalog, sales, shifts, void, reports, audit        │
│  PaymentProvider (mock sekarang, penyedia nyata kemudian)                                   │
│  PostgreSQL (RLS per tenant)  ·  CLI penyedia (`pnpm admin`)  ·  cadangan harian ke penyimpanan objek │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
        ▲
        │ HTTPS (online saja)
   HP pemilik (PWA, layar Owner): laporan lintas gerai dihitung di server
```

Dua mode layar mengikuti desain: tablet (kasir dan pemilik di meja kasir) dan HP (hanya pemilik, hanya ringkasan).

## 3. Stack dan alasannya

| Lapisan | Pilihan | Alasan |
| --- | --- | --- |
| Bahasa | TypeScript di semua paket | Satu bahasa untuk klien dan server. Aturan domain (hitung keranjang, diskon, kas seharusnya, validasi mutasi, templat teks audit) ditulis sekali di `packages/shared` dan dipakai kedua sisi. |
| Klien | PWA: React, Vite, Tailwind, TanStack Router | Rilis cepat tanpa toko aplikasi (usulan PRD). Bundel kecil untuk HP RAM 3 GB. |
| Basis data lokal | IndexedDB lewat Dexie | Stabil di Chrome Android kelas bawah, tanpa syarat cross-origin isolation. SQLite-WASM/OPFS lebih ekspresif tetapi lebih berat dan lebih rapuh di perangkat target. Laporan dihitung di server, jadi klien tidak butuh SQL agregat. Dievaluasi ulang di spike irisan 0. |
| Offline | Service worker (Workbox), `navigator.storage.persist()`, Background Sync bila tersedia | Antrean harus tahan aplikasi ditutup paksa. |
| Font | Inter dan Space Grotesk dihosting sendiri dan di-precache | Desain memuat font dari CDN; aplikasi harus jalan offline. Tampilan tidak berubah. |
| API | Hono di Node, zod, SQL langsung lewat `SqlRunner` (pg di produksi, PGlite di uji; tanpa ORM) | Ringan dan bertipe; skema zod dibagi dengan klien. |
| Basis data server | PostgreSQL | Transaksi ACID, Row-Level Security untuk multi-tenant, indeks parsial untuk aturan "satu shift aktif per laci" dan "satu void aktif per transaksi", jsonb untuk metadata audit. |
| Job latar | pg-boss, hanya bila dibutuhkan | Tanpa Redis. Dipakai untuk notifikasi push dan cadangan bila perlu. |
| Pembayaran | Antarmuka `PaymentProvider` (`createQris`, `getStatus`, `parseWebhook`) dengan implementasi mock | Penyedia belum dipilih. Ganti penyedia berarti ganti implementasi, bukan ubah alur. |
| Printer | `PrinterTransport` + encoder ESC/POS TypeScript | Lihat 3.2. |
| Pengujian | Vitest, Playwright, uji properti untuk sinkronisasi | Risiko terbesar proyek ada di sinkronisasi dan cetak. |

### 3.1 Multi-tenant

Satu basis data dan satu skema. Setiap tabel bertenant punya `tenant_id` dan RLS aktif dengan `SET LOCAL app.tenant_id` di setiap transaksi. Foreign key komposit `(tenant_id, id)` mencegah rujukan lintas tenant. Satu uji otomatis membuktikan tenant A tidak dapat membaca atau menulis data tenant B. Basis data per tenant ditolak karena terlalu mahal untuk paket Gratis.

### 3.2 Printer Bluetooth

Web Bluetooth hanya mendukung BLE, sedangkan banyak printer thermal 58 mm murah memakai Bluetooth Classic (SPP). Dukungan Web Serial lewat Bluetooth di Chrome Android perlu diverifikasi.

Irisan 0 menjalankan spike pada printer thermal 58 mm ESC/POS yang umum dan memutuskan:

- (a) Web Bluetooth saja, atau
- (b) cangkang Android tipis (Capacitor) dengan plugin SPP, atau
- (c) keduanya.

Encoder ESC/POS meniru tata letak struk di desain (lebar 300 px, 32 karakter pada 58 mm): nama usaha di tengah, garis putus, nomor dan waktu, "Kasir:", baris item (`qty x harga`, jumlah), TOTAL, "Bayar", "Ref:" bila ada, cap VOID bila void, "Terima kasih". Pemilihan perangkat memakai pemilih sistem; tidak ada layar pasangan di desain. Cadangan bila cetak gagal: kirim teks struk ke WhatsApp.

### 3.3 Autentikasi dan PIN

PIN 4 digit hanya punya 10.000 kemungkinan, jadi PIN bukan kredensial utama.

- Perangkat didaftarkan lewat tautan aktivasi sekali pakai dan memegang token perangkat yang dapat dicabut. Hanya perangkat terpercaya menampilkan layar masuk.
- **Kasir** masuk offline: hash PBKDF2 (WebCrypto, garam per pengguna) ada di perangkat dan diverifikasi lokal. Penghitung kunci kasir ada di perangkat.
- **Pemilik dan manajer** tidak pernah punya hash PIN di perangkat (snapshot mengirim `pinHash`/`pinSalt` kosong). PIN mereka diverifikasi server (`POST /auth/pin`) dengan argon2id (m=19 MiB, t=2, p=1; kolom `users.pin_secret`, tidak pernah dikirim ke klien). Pengguna lama tanpa hash argon2id ditingkatkan otomatis saat PIN pertama kali benar. Masuk sebagai pemilik wajib online.
- **Penguncian di server**: 5 kali salah berturut-turut mengunci pengguna 5 menit untuk semua perangkat (baris pengguna dikunci selama pemeriksaan agar tebakan paralel tidak melewati batas); pemilik membuka kunci lewat `pin_unlocked_at` (CLI sampai didesain). `/auth/pin` juga dibatasi laju per perangkat.
- **Bukti PIN**: verifikasi berhasil menerbitkan token acak 256 bit, terikat satu perangkat, berlaku 30 menit sejak pemakaian terakhir (maksimal 8 jam sejak terbit); hanya hash SHA-256 yang disimpan (`auth_tokens`, RLS per tenant). Dikirim lewat header `X-Laci-Auth` bersama token perangkat; di klien hanya di memori. Peran dibaca dari basis data pada setiap pemakaian, jadi pengguna yang diturunkan atau dinonaktifkan kehilangan akses seketika. Keluar mencabut token.
- **Tindakan pemilik wajib bukti PIN dan hanya online**: persetujuan/penolakan void (`POST /void/decide`, bukan lagi lewat outbox; `void.decide` di `/sync/push` selalu ditolak `owner_proof_required`), kelola menu (`/menu`, hanya peran pemilik), laporan pemilik dan bulanan (pemilik atau manajer). ID pengguna di isi permintaan tidak dipercaya; token kasir ditolak 403 di semua endpoint ini, tanpa token 401 `session_expired`. Klien yang menerima `session_expired` kembali ke layar masuk.
- Risiko yang diterima: bila perangkat kasir dikuasai, hash PBKDF2 kasir dapat ditebak offline. Mitigasi: KDF lambat, hanya pengguna di gerai itu yang ada di perangkat, token perangkat dicabut lewat CLI. Hash pemilik tidak ada di perangkat.

### 3.4 Hosting dan biaya

Kontainer tanpa vendor terkunci. Wilayah Singapura selama pengembangan, pindah ke Jakarta bila perlu setelah ada pelanggan. Anggaran sementara maksimal Rp500 ribu per bulan (satu VM atau PaaS kecil dengan PostgreSQL, ditambah penyimpanan objek untuk cadangan). Cadangan harian `pg_dump` ke penyimpanan objek; uji pemulihan di irisan 14. Penyedia dipilih di irisan 0. Tinjauan UU PDP dilakukan sebelum rilis publik.

## 4. Skema database

Aturan umum: ID berupa UUIDv7 (dibuat di klien untuk data transaksional). Uang berupa `bigint` rupiah tanpa desimal. Waktu berupa `timestamptz` UTC; `business_date` (tanggal di zona waktu outlet) dihitung server saat ingest. Tabel master memakai soft delete. Tabel fakta bersifat hanya-tambah.

### 4.1 Tenant dan akses

| Tabel | Kolom kunci | Catatan |
| --- | --- | --- |
| `tenants` | nama usaha, status (`active`/`suspended`) | Tanpa paket atau batas (migrasi 0014 menghapus kolom `plan`). Dibuat penjual lewat `pnpm admin tenant:create`. |
| `tenant_settings` | tenant (PK), nama gerai, alamat, telepon, teks penutup, lebar kertas (58/80), bank, nomor rekening, atas nama, `qris_key` | Satu baris per tenant, RLS. Dibawa ke perangkat lewat `GET /sync/snapshot` (bidang `settings`). Gambar QRIS di ObjectStorage (`/media/…`). |
| `owner_recovery_codes` | tenant, pengguna pemilik, `code_hash` (argon2id), dibuat | Kode asli tidak pernah disimpan; satu kode aktif per pemilik. |
| `recovery_lockouts` | tenant, `failed_count`, `locked_until` | 5 salah mengunci pemulihan 15 menit memakai jam basis data. |
| `outlets` | tenant, nama, kode pendek, alamat, `timezone` | Skema multi-outlet sejak awal; outlet baru lewat CLI. |
| `registers` (laci) | outlet, nama, kode | Satu laci terikat satu perangkat. |
| `devices` | outlet, `kind` (`register`/`owner`), `register_id` (hanya untuk `register`), nama, `token_hash`, `last_seen_at`, `revoked_at` | Token perangkat; aktivasi lewat tautan sekali pakai. Batas perangkat paket menghitung `kind = 'register'` saja. |
| `device_activations` | `token_hash`, perangkat, `expires_at`, `used_at` | Sekali pakai dan kedaluwarsa singkat. |
| `users` | tenant, nama, `role` (`owner`/`manager`/`cashier`), `pin_hash`, `pin_failed_count`, `locked_until`, aktif | `manager` dicadangkan di enum; tanpa UI dan tanpa logika izin sampai ada desain. |
| `user_outlets` | pengguna, outlet | Outlet yang boleh diakses. |
| `work_schedules` | pengguna, label ("Pagi"), `start_minute`, `end_minute` | Jendela masuk mulai 30 menit sebelum jam mulai (sesuai desain). Pemilik tidak punya jadwal ("Akses penuh"). |

### 4.2 Katalog

| Tabel | Kolom kunci |
| --- | --- |
| `categories` | nama, urutan (desain: Kopi, Non-kopi, Makanan, Camilan; "Semua" adalah filter, bukan data) |
| `products` | nama, kategori, harga, barcode, SKU, aktif, urutan, `photo_key` (kunci objek foto; nama unik per tenant tanpa membedakan huruf) |
| `modifier_groups` | nama (Ukuran, Gula, Tambahan), `selection` (`single`/`multi`), wajib |
| `modifier_options` | grup, nama, selisih harga, bawaan (Reguler, Normal), urutan |
| `product_modifier_groups` | produk, grup |

Foto menu disimpan di penyimpanan objek (`ObjectStorage`; lokal dulu, S3/R2 kemudian) dengan kunci `tenant/uuid.jpg|png`; basis data hanya menyimpan kuncinya. Dilayani publik di `/media/…` (kunci acak, isi tak pernah berubah, di-cache selamanya oleh service worker).

### 4.3 Penjualan (hanya-tambah)

| Tabel | Kolom kunci | Catatan |
| --- | --- | --- |
| `transactions` | ID klien, outlet, register, shift, kasir, perangkat, `receipt_no` (integer per laci), `discount_percent`, subtotal, diskon, total, `business_date`, `client_created_at`, `server_received_at`, `device_seq`, `status` (`completed`/`void`) | Tampil sebagai `#n`; awalan laci hanya bila outlet punya lebih dari satu laci. Unik `(register_id, receipt_no)`. Trigger menolak perubahan kolom selain `status`. |
| `transaction_items` | transaksi, produk, nama, `detail` (teks tampil), harga satuan, kuantitas, total baris | Salinan harga membuat laporan dan struk lama tetap benar. Harga modal dan laba kotor dihapus (irisan 17, desain 11 Des 2026). |
| `transaction_item_modifiers` | item, grup, opsi, selisih harga | Snapshot nama dan harga. |
| `payments` | transaksi, `method` (`tunai`/`qris`/`debit`/`transfer`), jumlah, uang diterima, referensi, `provider_ref` | Satu pembayaran per transaksi di v1. |

### 4.4 Void

`void_requests`: transaksi, pengaju, alasan, `pin_confirmed_locally`, `status` (`pending`/`approved`/`rejected`), penyetuju, waktu. Indeks unik parsial pada `transaction_id` untuk status `pending` dan `approved`. Permintaan yang ditolak boleh diajukan lagi (sesuai tombol void yang aktif kembali di desain). `transactions.status` berubah menjadi `void` hanya saat persetujuan. Transaksi tidak pernah dihapus.

### 4.5 Shift

| Tabel | Kolom kunci | Catatan |
| --- | --- | --- |
| `shifts` | register, kasir, `opened_at`, `closed_at`, modal awal, kas seharusnya, kas fisik, selisih, `conflict` | Indeks unik parsial `(register_id) WHERE closed_at IS NULL`. |
| `cash_movements` | shift, arah (masuk/keluar), jumlah, keterangan | Keterangan bawaan "Kas masuk" atau "Kas keluar" seperti di desain. |

Kas seharusnya = modal awal + penjualan tunai + kas masuk − kas keluar (transaksi void tidak dihitung).

### 4.6 Audit dan sinkronisasi

| Tabel | Kolom kunci | Catatan |
| --- | --- | --- |
| `audit_log` | tenant, pelaku, nama pelaku (salinan), aksi, objek, `meta` jsonb, waktu, perangkat | Hanya-tambah: UPDATE dan DELETE dicabut dan ada trigger penolak. Teks Indonesia dirender dari templat berdasarkan contoh di desain. |
| `applied_mutations` | `mutation_id` (PK), perangkat, `device_seq`, tipe, hasil, alasan | Idempotensi push. |
| `change_log` | tenant, `seq`, entitas, ID, operasi | `seq` dari `tenant_counters` dalam transaksi yang sama dengan perubahan, agar tidak berlubang. |
| `tenant_counters` | tenant, `seq` terakhir | |

**Tidak dibuat:** `customers`, `receivable_entries`, tabel stok, `product_outlet_prices`, pengaturan struk, `invoices` dan `subscriptions` (menunggu desain).

### 4.7 Laporan

Dihitung dari `transactions`, `transaction_items`, dan `payments` dengan indeks `(outlet_id, business_date)`; transaksi void dikecualikan. Tabel rollup baru ditambahkan bila pengukuran menunjukkan perlu; 5.000 transaksi per hari per outlet masih nyaman untuk agregasi langsung.

## 5. Strategi sinkronisasi offline

### 5.1 Prinsip

- Klien menulis ke Dexie dan tabel `outbox` dalam **satu transaksi IndexedDB**, jadi tidak ada keadaan setengah tersimpan.
- Penjualan yang sudah terjadi di meja kasir tidak pernah ditolak server.
- Master data (produk, harga, pengguna, modifier, jadwal) hanya mengalir **dari server ke klien**; edit hanya terjadi online di sisi server. Jadi tidak ada konflik tulis klien untuk master data.

### 5.2 Push (klien ke server)

Mutasi: `{ mutation_id (UUIDv7), device_id, device_seq, type, payload, schema_version, client_ts }`.

| Tipe | Isi |
| --- | --- |
| `sale.create` | Transaksi, item, modifier, dan pembayaran dalam satu mutasi |
| `shift.open`, `shift.close` | Modal awal; kas fisik dan selisih |
| `cash.add` | Kas masuk atau keluar dengan keterangan |
| `void.request` | Alasan; PIN kasir sudah diverifikasi lokal |
| `void.decide` | Setujui atau tolak (oleh pemilik) |
| `audit.log` | Login, logout, login di luar jadwal |

`POST /sync/push` mengirim batch berurutan. Server menerapkan menurut `device_seq` dalam satu transaksi Postgres per mutasi dan menolak duplikat lewat `applied_mutations`. Balasan per mutasi: `applied`, `duplicate`, atau `rejected(alasan)`. Klien mengulang dengan exponential backoff. Pemicu: event online, aplikasi dibuka, Background Sync, timer saat aktif. Mutasi `rejected` masuk antrean "perlu tindakan"; itulah dasar metrik "kegagalan sinkron" PRD (target di bawah 0,1%).

### 5.3 Pull (server ke klien)

Master data (katalog, pengguna) ditarik lewat snapshot (`GET /sync/snapshot`, diulang tiap putaran sinkron). Fakta (transaksi, status void, permintaan dan keputusan void, shift, kas, audit) ditarik lewat `GET /sync/pull?since=<ms jam server>`: baris gerai perangkat yang `updated_at`-nya (trigger server) sejak kursor, maksimal 1000 per jenis per halaman (`more`), idempoten per ID, dengan tumpang tindih 2 menit. Hanya perangkat laci; tarikan pertama 30 hari. (Rancangan awal memakai `change_log` bernomor urut; kursor waktu dipilih agar penulisan penjualan tidak berebut satu baris penghitung.) Pada aktivasi atau bila kursor kedaluwarsa, klien mengambil snapshot: katalog, pengguna gerai, shift terbuka, dan transaksi 30 hari terakhir. Transaksi lokal yang sudah tersinkron dan lebih tua dari 30 hari dipangkas. Tablet membaca Riwayat dari data lokal. Layar Owner di HP memakai API laporan (online saja).

### 5.4 Aturan konflik dan invarian

| Hal | Aturan |
| --- | --- |
| Fakta hanya-tambah (transaksi, pembayaran, kas, void, audit) | Tidak ada konflik. Insert idempoten per ID klien. |
| Satu shift aktif per laci | Dijaga secara konstruksi: laci terikat satu perangkat. Indeks unik di server sebagai jaring pengaman. Bila tetap bentrok, shift ditandai `conflict`, transaksi tetap diterima, dan pemilik diberi peringatan. |
| Nomor `#n` | Penghitung per laci di perangkat. Bila perangkat dipasang ulang, penghitung dilanjutkan dari nilai tertinggi di server. |
| Void | Kasir mengajukan; transaksi tetap aktif sampai pemilik memutuskan. Pemilik dapat memutuskan di perangkat mana pun setelah permintaan tersinkron. Keputusan mengubah status di server dan tersebar lewat pull. Void ganda pada transaksi yang sama menjadi no-op yang dicatat. |
| Jam perangkat | Tidak dipercaya untuk urutan; urutan memakai `device_seq`. Server menyimpan `client_created_at` dan `server_received_at` dan menandai selisih besar. |
| Validasi server | Server menghitung ulang total dan kas seharusnya dengan aturan dari `packages/shared`. Selisih dengan klien diberi penanda audit, tidak ditolak. |
| Tagihan | Tidak pernah memblokir unggahan penjualan yang sudah terjadi. |
| Versi | Dexie punya migrasi. Server menerima `schema_version` N dan N−1; klien yang terlalu lama diminta memperbarui setelah antreannya kosong. |

### 5.5 QRIS dan jaringan

QRIS memakai gambar QRIS statis gerai dari Pengaturan (migrasi 0011; gambar dihangatkan ke cache service worker saat sinkron), jadi tampil dan bisa dikonfirmasi juga saat offline. Konfirmasi tetap manual oleh kasir ("Dana QRIS telah diterima"); `payments.confirmed_by`/`confirmed_by_name` (migrasi 0012) mencatat kasir pengonfirmasi. Rekening transfer ikut tampil dengan tombol "Salin nomor". `POST /payments/qris` dan `PaymentProvider` mock tidak dipakai lagi (kode `payments/provider.ts` dibiarkan sebagai titik sambung penyedia nanti).

### 5.6 Pengujian kekacauan

Harness menjalankan N penjualan acak dengan jaringan putus, paket ganda, urutan terbalik, dan aplikasi dimatikan paksa. Hasil yang diwajibkan: server memuat tepat N transaksi, tanpa duplikat dan tanpa kehilangan. Wajib lulus sebelum pilot.

## 6. Mode tampilan dan token desain

- Token (warna, ukuran, radius, font, teks) diambil dari kedua berkas desain ke `apps/web/src/design/tokens.ts` dan menjadi tema Tailwind. Contoh: aksen `#0B6E4F`, tinta `#1B2421`, latar `#EEF0EE`, garis `#D5DBD7`; target sentuh 44 px; tombol bayar 56 px; keranjang 392 px; navigasi 88 px.
- Lebar ≥ 768 px: layar kasir dan pemilik versi Main. Lebar < 768 px: pemilik melihat layar Owner; kasir melihat satu kalimat "Gunakan tablet atau layar yang lebih lebar untuk kasir." (tambahan di luar desain).
- Status jaringan di bilah atas hanya statis (Online, atau Offline dengan jumlah tertunda). Perilaku ketuk untuk beralih di desain adalah simulasi prototipe dan tidak diimplementasikan.

## 7. Struktur folder

```
laci/
├─ apps/
│  ├─ web/                      # PWA
│  │  └─ src/
│  │     ├─ app/                # router, shell, service worker, penjaga lebar layar
│  │     ├─ design/             # tokens.ts, komponen dasar
│  │     ├─ features/
│  │     │  ├─ login/           # kartu pengguna, PIN, penguncian
│  │     │  ├─ jual/            # grid, keranjang, modifier, bayar, sukses
│  │     │  ├─ riwayat/         # daftar, filter, struk, void, setujui/tolak
│  │     │  ├─ shift/           # buka, kas masuk/keluar, tutup, daftar shift pemilik
│  │     │  ├─ ringkasan/       # versi Main (satu gerai)
│  │     │  ├─ ringkasan-gerai/ # versi Owner (semua gerai, HP)
│  │     │  └─ audit/
│  │     ├─ db/                 # skema Dexie, repositori, migrasi
│  │     ├─ sync/               # outbox, mesin push/pull, penerap perubahan
│  │     ├─ printing/           # encoder ESC/POS, transport
│  │     └─ i18n/               # teks Indonesia, format Rupiah
│  ├─ landing/                  # halaman pemasaran statis (Vite + React), bukan bagian PWA; vercel.json
│  └─ api/
│     └─ src/
│        ├─ modules/            # auth, sync, catalog, sales, shifts, void, reports, audit
│        ├─ db/                 # skema Drizzle, migrasi SQL, kebijakan RLS, trigger
│        ├─ payments/           # PaymentProvider, mock
│        ├─ jobs/               # pg-boss (bila perlu)
│        └─ cli/                # CLI penyedia (admin): tenant, outlet, laci, pengguna, produk, modifier,
│                               # jadwal, tautan aktivasi, buka kunci PIN, cabut perangkat
├─ packages/
│  ├─ shared/                   # skema zod mutasi, uang, hitung keranjang dan diskon, kas seharusnya, templat audit
│  └─ config/                   # tsconfig, eslint
├─ e2e/                         # Playwright, uji kekacauan jaringan, daftar periksa kesesuaian desain
├─ infra/                       # kontainer, deploy, cadangan
└─ docs/                        # PRD.md, ARCHITECTURE.md, design/ (termasuk screens/), catatan keputusan
```

Folder `apps/android` dibuat hanya bila spike printer mewajibkannya. `apps/web` dan `apps/api` tidak saling mengimpor; keduanya hanya mengimpor `packages/shared`. Satu pengecualian tercatat: `apps/landing` mengimpor `apps/web/src/features/jual/cart.ts` (berkas murni tanpa dependensi) agar pratinjau kasir memakai logika keranjang yang sama dengan aplikasi; berkas itu harus tetap bebas impor.

**Penerapan `apps/landing` di Vercel** (situs statis, terpisah dari PWA dan API; konfigurasi di `apps/landing/vercel.json`):

1. Impor repositori di Vercel, lalu atur **Root Directory** ke `apps/landing`. Biarkan "Include source files outside of the Root Directory" aktif, karena build memerlukan `packages/shared` dan `apps/web/src/features/jual/cart.ts`.
2. **Node.js Version** 22.x. Preset framework Vite; perintah pasang, build, dan folder keluaran (`dist`) sudah diatur di `vercel.json` (`cd ../.. && pnpm install --frozen-lockfile`, lalu `cd ../.. && pnpm --filter @laci/landing build`). `@laci/shared` dipakai langsung dari sumbernya sehingga tidak perlu dibangun terpisah.
3. Deploy. Berkas di `/assets` di-cache setahun (nama berkas ber-hash); semua rute lain diarahkan ke `index.html`.

Perintah yang sama secara lokal dari `apps/landing`: `sh -c "cd ../.. && pnpm --filter @laci/landing build"`.

## 8. Urutan pengerjaan (irisan vertikal)

Tiap irisan berjalan dari UI sampai basis data dan bisa didemokan.

**Kriteria umum selesai untuk setiap irisan:**

1. Typecheck dan lint bersih; uji unit dan integrasi lulus.
2. Layar yang dibangun cocok dengan desain: teks, ukuran, warna, dan perilaku dari berkas desain, dicek lewat daftar periksa gaya terhitung per elemen (Playwright membaca computed style). Perbandingan visual terhadap tangkapan layar berstatus **belum dapat diverifikasi otomatis** sampai `docs/design/screens/` tersedia.
3. Peristiwa audit terkait tercatat.
4. Alur berjalan offline bila berlaku.
5. Tidak ada layar atau teks baru di luar desain, kecuali yang tercatat di 9.3.

| # | Irisan | Rujukan desain | Kriteria selesai |
| --- | --- | --- | --- |
| 0 | **Fondasi dan spike.** Monorepo, CI, Postgres, staging, PWA terpasang, token desain, font dihosting sendiri. Spike printer thermal 58 mm ESC/POS. Spike performa di HP RAM 3 GB. | Token dari kedua berkas | CI hijau. PWA dapat dipasang dan terbuka offline. Laporan spike tertulis dan memutuskan transport printer (BLE, SPP lewat cangkang, atau keduanya) serta Dexie atau SQLite. Ketukan ke keranjang terukur di bawah 100 ms pada data uji 14 dan 500 produk. |
| 1 | **Tenant, RLS, provisioning, aktivasi perangkat, snapshot katalog.** CLI membuat tenant, gerai, laci, pengguna, produk, modifier, jadwal, dan tautan aktivasi. | — (tanpa layar) | Data contoh "Kedai Pelita" (3 pengguna, 14 produk, modifier Ukuran, Gula, Tambahan) masuk lewat CLI. Uji RLS: tenant lain tidak terbaca. Tautan aktivasi hanya berlaku sekali dan kedaluwarsa. Perangkat dengan token menarik snapshot ke Dexie; token dicabut ditolak. Batas Gratis (50 produk, 1 perangkat) ditegakkan. |
| 2 | **Layar masuk dan kerangka aplikasi.** Kartu pengguna dengan chip status, tombol PIN, navigasi per peran, bilah atas, Keluar, penguncian PIN, audit login/logout/di luar jadwal. | Main: layar masuk, navigasi, bilah atas | Login offline berhasil. PIN salah menampilkan "PIN tidak sesuai. Silakan coba kembali." 5 kali salah menampilkan "Terlalu banyak percobaan. Coba lagi dalam 5 menit." Login di luar jadwal tercatat. Navigasi kasir (Jual, Riwayat, Shift) dan pemilik (Riwayat, Shift, Ringkasan, Audit) sesuai desain. Lebar < 768 px menampilkan kalimat pemberitahuan. |
| 3 | **Penjualan tunai pertama, ujung ke ujung.** Buka shift dengan modal awal, Jual dasar (ketuk produk), bayar tunai, layar sukses, outbox dan push idempoten. | Main: Shift (buka), Jual, dialog bayar tunai, sukses | Transaksi muncul di server tepat sekali. Tiga ketukan (Bayar, Uang pas, Terima tunai) menyelesaikan penjualan. Tombol bayar terkunci tanpa shift dengan teks "Buka shift terlebih dahulu". Saran uang pas dan pembulatan 10rb/50rb/100rb benar. |
| 4 | **Pengerasan offline.** Indikator Online / Offline · n tertunda, retry, tahan tutup paksa, harness kekacauan. | Main: pil status jaringan, catatan "Tersimpan di perangkat…" | Uji kekacauan (5.6) lulus: N penjualan acak menghasilkan tepat N transaksi di server. Aplikasi dimatikan paksa tidak menghilangkan antrean. |
| 5 | **Keranjang lengkap.** Lembar modifier, diskon 10%, tombol −/+ dengan "Urungkan" 4,5 detik, Tahan pesanan dan antrean, pencarian, kategori, tampilan foto atau ringkas. | Main: Jual (grid, keranjang, lembar pilihan) | Harga modifier benar (Besar +4rb, Shot tambahan +5rb, Susu oat +6rb). Antrean dan keranjang dikosongkan saat login dan logout seperti desain. Struk lama tidak berubah setelah harga produk diubah (uji harga snapshot). Kolom cari juga mencocokkan barcode dari pemindai fisik. |
| 6 | **Pembayaran non-tunai.** QRIS lewat `PaymentProvider` mock (berlaku 5 menit, nonaktif offline), debit, transfer dengan referensi. | Main: dialog bayar (QRIS, Debit, Transfer) | QRIS nonaktif offline dengan teks desain. Referensi tersimpan dan tampil di struk dan riwayat. Mengganti penyedia hanya mengganti implementasi `PaymentProvider`. |
| 7 | **Shift lengkap.** Ringkasan kas tunai, kas masuk dan keluar, rekap non-tunai, tutup shift dengan selisih dan keluar otomatis, pesan satu shift per laci, daftar shift untuk pemilik. | Main: Shift (kasir dan pemilik), catatan di layar masuk | Selisih lokal sama dengan hitungan server pada skenario offline. Shift kedua di laci yang sama ditolak dengan pesan desain. Teks selisih ("Sesuai…", "Selisih kurang…", "Selisih lebih…") cocok desain. Setelah tutup shift, kasir keluar dan layar masuk menampilkan catatan desain. |
| 8 | **Riwayat dan lihat struk.** Filter Semua, Tunai, Non-tunai, Void; kasir hanya miliknya, pemilik semua; hanya hari ini. | Main: Riwayat, struk | Filter menghasilkan himpunan yang benar. Struk menampilkan harga saat transaksi. Kolom dan urutan (terbaru di atas) sesuai desain. |
| 9 | **Cetak struk dan WhatsApp.** Cetak Bluetooth (transport hasil spike) dan kirim teks struk lewat `wa.me`. | Main: layar sukses, struk | Cetak berhasil pada printer yang lolos spike. Kegagalan printer tidak menghalangi transaksi dan tidak menghilangkan struk. Label berubah menjadi "Struk dicetak" seperti desain. |
| 10 | **Void.** Pengajuan dengan alasan (pilihan atau teks) dan PIN kasir, dialog "Permintaan telah dikirim", status "Void menunggu persetujuan (alasan)", Setujui atau Tolak oleh pemilik. | Main: dialog void, Riwayat | Transaksi tetap aktif sampai disetujui. Ditolak mengaktifkan kembali tombol void. Setiap langkah masuk audit. Void ganda tidak berefek. Transaksi tidak pernah terhapus. |
| 11 | **Layar Audit pemilik.** | Main: Audit | Teks baris sama dengan contoh di desain untuk semua jenis peristiwa. Hanya hari ini. Uji trigger membuktikan log tidak dapat diubah. |
| 12 | **Ringkasan pemilik di tablet.** Omzet, jumlah transaksi, rata-rata, omzet per jam, produk terlaris, metode pembayaran. | Main: Ringkasan | Angka cocok dengan hitungan tangan dari data uji. Void tidak dihitung. Laba kotor dihapus dari desain (irisan 17). |
| 13 | **Ringkasan bisnis di HP (Owner).** Hari ini / 7 hari, total, per gerai yang bisa dibuka, "Perlu tindak lanjut". | Owner | Angka dihitung server lintas gerai. Peringatan selisih kas dan jumlah void tertunda muncul sesuai data. Tampil hanya pada lebar HP untuk pemilik. |
| 14 | **Kesiapan pilot.** Cadangan dan uji pemulihan, pemantauan sinkron, pembatasan laju, uji beban 5.000 transaksi per hari, notifikasi push untuk pemilik (opsional). | Dialog "Permintaan telah dikirim" | Pemulihan dari cadangan berhasil di staging. Uji beban lulus. Kegagalan sinkron di bawah 0,5% pada uji kekacauan. Tanpa push, lencana permintaan void di Riwayat tetap berfungsi. |
| 15 | **Tarik data lintas perangkat (pull).** Perubahan dari `change_log` (transaksi, keputusan void, audit, shift) ditarik ke perangkat lain. | — (tanpa layar) | Pemilik di tablet lain melihat transaksi, audit, dan keputusan void yang dibuat di perangkat lain; kasir menerima keputusan void. Tanpa duplikasi. |
| 16 | **Diskon persen.** Kolom persen 0 sampai 100 menggantikan tombol 10%. | Main: keranjang | Hanya angka; server menghitung ulang total. |
| 17 | **Hapus laba kotor dan harga modal.** | Main: Ringkasan | Kartu laba kotor hilang; kolom harga modal dihapus dari skema dan seed. |
| 18 | **Baris Riwayat.** Teks item tidak terpotong; status void dan alasan di baris sendiri. | Main: Riwayat | Uji tampilan pesanan 10 item dengan alasan panjang. |
| 19 | **Omzet bulanan.** 12 bulan tahun berjalan dihitung server; void tidak dihitung. | Main: Ringkasan | Satuan juta rupiah, satu desimal, koma; bulan berjalan ikut bertambah. |
| 20 | **Kelola menu pemilik.** Daftar, cari, filter, tambah, ubah, Ya/Tidak, foto (JPG/PNG, 2 MB), nonaktifkan, hapus menu (9.3); audit; penyimpanan objek. | Main: Menu | Hanya pemilik; harga lama di transaksi lama tidak berubah; katalog kasir diperbarui lewat snapshot. |
| 21 | **Otentikasi sisi server untuk tindakan pemilik.** PIN pemilik/manajer argon2id di server, kunci 5×/5 menit di server, token bukti 30 menit, `void.decide`, menu, dan laporan pemilik wajib token; hanya online. | (tanpa perubahan tampilan) | Tanpa token 401; token kasir 403; kunci dan kedaluwarsa teruji; hash pemilik tidak ada di perangkat. |
| 22 | **HP pemilik: persetujuan void.** Kartu "Void menunggu persetujuan" (lencana, daftar, alasan), lembar "Masukkan PIN pemilik" dengan penguncian 5×/5 menit dari server, perilaku offline. | Owner | Setujui/Tolak lewat PIN di HP; PIN salah menghitung sisa percobaan; offline menolak dengan teks yang disetujui. |
| 23 | **Notifikasi push void baru.** Langganan Web Push (VAPID) untuk pemilik/manajer, anti-banjir 10 dtk per gerai, tanpa data sensitif; batal saat keluar. | Owner (baris pengaturan, 9.3) | Notifikasi sampai ke HP lewat kabel USB tanpa membuka server ke internet; payload minim. |
| 24 | **Kelola pengguna (pemilik).** Tambah kasir, jadwal (Pagi/Siang/Atur sendiri), atur ulang PIN, aktif/nonaktif, buka kunci PIN; server mencatat audit tanpa PIN; kunci PIN kasir dibatalkan memakai jam server (`serverNow` pada snapshot). | Main: Kelola pengguna | Kasir baru bisa masuk (juga offline); nonaktif saat shift berjalan ditolak; semua teks di 9.3. |
| 25 | **Penerapan produksi.** Dockerfile api dan web, Caddy (HSTS, CSP), docker-compose pengembangan dan produksi, `.env.example`, `docs/DEPLOY.md`, CI hanya `pnpm check`. | — | Belum diuji di server nyata (tanpa Docker di laptop pengembangan). |
| 26 | **Penyimpanan foto S3/R2.** `S3ObjectStorage` (SigV4 tulis tangan) dipilih lewat `STORAGE_DRIVER`; bawaan lokal. | — | Cocok dengan vektor resmi AWS; diuji dengan S3 tiruan. |
| 27 | **Pengerasan keamanan.** Header keamanan, CORS sempit, batas isi 3 MB, batas laju tulis pemilik, galat generik, `audit_log` hanya-tambah di tingkat hak akses, `SECURITY.md`. | — | `hardening.test.ts` (11 tes). |
| 28 | **Stabilisasi tes.** Batas waktu dan paralelisme tes dibatasi, tes acak diperbaiki. | — | `pnpm check` stabil. |
| 29 | **Kualitas lintas bidang (sesi otomatis 2).** Uji malam (`docs/UJI-MALAM.md`), tes zona waktu WITA dan tes properti uang, ketahanan sinkronisasi (2.000 transaksi, kekacauan), uji migrasi dari tiap versi (kunci penasihat), skrip kesesuaian teks desain (`docs/DESIGN-PARITY.md`), aksesibilitas axe-core (`docs/AKSESIBILITAS.md`), tes golden struk 58/80 mm, pemisahan kode dan anggaran ukuran (`docs/PERFORMA.md`), kenaikan dependensi mayor (node-server 2, vite 6, vitest 4, zod 4), operasional (`/health/ready`, ID permintaan, penutupan rapi, `docs/RUNBOOK.md`). | tanpa layar baru | Semua tes hijau; e2e penuh 62 lulus. Detail dan batas di `docs/PROGRESS.md`. |
| 30 | **Pengaturan gerai (T1).** `tenant_settings` (0011), `GET/PUT /settings` multipart, layar Pengaturan, struk dan nama gerai dari pengaturan, audit dengan rekening dimasker. | Main: Pengaturan | Pemilik menyimpan online; perangkat lain menerima lewat snapshot; `settings.test.ts`, `e2e/pengaturan.spec.ts`. |
| 31 | **QRIS statis dan rekening di kasir (T2).** Dialog bayar memakai gambar QRIS dan rekening dari Pengaturan, offline tetap jalan; kasir pengonfirmasi dicatat (0012). | Main: dialog pembayaran | `e2e/jual.spec.ts`. |
| 32 | **Pemulihan PIN pemilik (T3).** Kode pemulihan (hash argon2id, 0013), pemulihan di layar masuk, kunci 15 menit di server. | Main: login dan Pengaturan | `recovery.test.ts` (11), `e2e/pemulihan.spec.ts`. |
| 33 | **CLI penyedia (T4).** `pnpm admin` tanpa pendaftaran mandiri; paket dan batas dihapus (0014). | — | `admin.test.ts`. |
| 34 | **Toast jaringan (T5).** Satu toast per perubahan status. | Main | `useNetworkToasts.test.tsx`, e2e offline. |

### Menunggu desain (tidak dijadwalkan)

Irisan ini tetap berstatus "menunggu desain" sampai pemilik produk menyediakan desainnya. Sementara itu kebutuhannya dipenuhi CLI penyedia (`pnpm admin`).

| Area | Kebutuhan PRD | Pengganti sementara |
| --- | --- | --- |
| Pendaftaran dan onboarding | Ditiadakan: tidak ada pendaftaran mandiri (produk dijual sekali jadi) | `pnpm admin tenant:create` membuat tenant, gerai, laci, pemilik, PIN awal, kode pemulihan, dan tautan aktivasi |
| Produk | Impor CSV/Excel, kelola kategori (kelola menu, foto, nonaktifkan sudah ada: irisan 20) | CLI atau seed |
| Pengguna dan jadwal | Kelola kasir, jadwal (dibangun di irisan 24 dari desain "Kelola pengguna"); pembatasan jadwal ketat tetap menunggu desain | Layar Pengguna; CLI untuk pemilik awal |
| Perangkat | Aktivasi dan pencabutan | Tautan aktivasi lewat CLI; pencabutan lewat CLI |
| Tagihan | Ditiadakan (penjualan sekali jadi); pemulihan akun pemilik: kode pemulihan di layar atau CLI `owner:reset-pin` | Tidak ada tagihan |
| Kunci PIN | Pemilik membuka kunci | Layar Pengguna ("Buka kunci", irisan 24); CLI `pin:unlock` tetap ada |
| Privasi | Ekspor dan hapus data akun | Prosedur manual |
| Riwayat dan Audit | Filter tanggal | Hanya hari ini |
| Peran Manajer | Hak akses menengah | Ada di enum skema; tanpa UI dan tanpa logika izin |
| Persetujuan void di Owner HP | Pemilik yang hanya memegang HP menyetujui atau menolak void | Dibangun di irisan 22 (desain Owner terbaru) |
| Fase 3 | Multi-outlet (pembuatan), pecah bayar, refund parsial | Belum ada |

## 9. Perbedaan PRD dan desain

Desain menang. Tabel berikut harus dilaporkan kepada pemilik produk.

### 9.1 Layar dan fitur PRD yang tidak ada di desain (tidak dibangun)

| Item PRD | Keadaan di desain | Perlakuan |
| --- | --- | --- |
| Pendaftaran, onboarding, percobaan 14 hari, tagihan, pemulihan akun (P0) | Tidak ada | Menunggu desain; CLI sementara |
| CRUD produk dan kategori, foto produk, impor CSV/Excel (P0) | Tidak ada; produk memakai ikon per kategori | Menunggu desain; kolom foto ditunda |
| Kelola pengguna dan jadwal, pembatasan jadwal ketat | Tidak ada | Menunggu desain; CLI |
| Pemindaian barcode lewat kamera (P0) | Hanya placeholder teks "pindai barcode" | Tanpa kamera; pemindai fisik masuk lewat kolom cari |
| Diskon per item (P0) | Satu diskon 10% per transaksi | Ikuti desain |
| Catatan pesanan (P0) | Tidak ada | Tidak dibangun |
| Geser ke kiri untuk hapus item | Tombol − sampai nol, lalu "Urungkan" | Ikuti desain |
| Peran Manajer (P0) | Hanya Kasir dan Pemilik | Ada di enum skema; tanpa UI dan tanpa logika izin |
| Persetujuan void dari HP pemilik | Kartu Owner hanya menampilkan peringatan, tanpa tombol | Menunggu desain; v1 persetujuan hanya di Riwayat (tablet) |
| Void langsung oleh pemilik yang login | Tombol void tidak tampil untuk pemilik; hanya Setujui dan Tolak pada permintaan kasir | Ikuti desain |
| Status "Menyinkronkan (n tertunda)" | Hanya Online dan "Offline · n tertunda" | Ikuti desain |
| Keranjang sebagai panel bawah di HP | Layar kasir hanya tablet | Kasir hanya tablet ≥ 768 px |
| Riwayat 30 hari dengan filter | Hanya hari ini, tanpa tanggal | Data lokal 30 hari; UI hari ini |
| Pencabutan perangkat oleh pemilik, ekspor dan hapus data | Tidak ada | Menunggu desain; CLI |
| Pengaturan struk | Tidak ada | Struk tetap seperti desain |

### 9.2 Perbedaan isi antara PRD dan desain

| Hal | PRD | Desain (dipakai) |
| --- | --- | --- |
| Multi-outlet | P1, fase 3 | Layar Owner menampilkan beberapa gerai. Skema multi-outlet ada sejak awal; layar Owner dibangun di irisan 13; pembuatan gerai baru lewat CLI. |
| Waktu urungkan | 5 detik | 4,5 detik |
| Nomor transaksi | Tidak ditentukan | `#1031`, penghitung per laci |
| Isi struk | Tidak ditentukan | Tanpa uang diterima dan kembalian |
| Konfirmasi QRIS | Dinamis | Konfirmasi manual oleh kasir |
| Antrean tahan dan keranjang saat logout | Tidak ditentukan | Dikosongkan saat login dan logout |
| Tempat persetujuan void | Menu Riwayat | Layar Main: Riwayat (final). Kartu Owner menyebut "log audit" dan tetap hanya peringatan. |
| Teks dialog void vs perilaku | Void tidak menghapus transaksi | Desain 11 Des 2026 sudah direvisi: "Masukkan PIN untuk mengajukan pembatalan (void) transaksi." Perbedaan ini selesai. |
| Jadwal masuk | Login di luar jadwal tercatat | Chip "Di luar jadwal"; jendela masuk dimulai 30 menit sebelum jam mulai |
| Tombol status jaringan | Indikator | Tombol simulasi di prototipe; implementasi hanya indikator |
| Petunjuk PIN prototipe di layar masuk | Tidak ada | Teks "Untuk prototipe: PIN Dimas 1111, ..." tidak dibawa ke aplikasi (membocorkan PIN). |
| Tinggi bilah atas | Tidak ditentukan | Desain memakai content-box (64 px + garis 1 px); aplikasi memakai border-box (total 64 px). Selisih 1 px. |
| Bahasa void di dialog PIN | "Konfirmasi PIN kasir" | Teks dialog direvisi pemilik produk menjadi "Masukkan PIN untuk mengajukan pembatalan (void) transaksi." |

### 9.3 Tambahan di luar desain (harus dilaporkan)

#### Ringkasan: teks menunggu persetujuan pemilik

**Keputusan 2026-12-15:** pemilik produk menyetujui teks butir 1 sampai 4 dan 6 serta teks Pengaturan, pemulihan PIN, audit, dan hapus menu; butir 5 (Manajer) ditunda; butir 13 belum ditinjau. Satu tabel bersih untuk keputusan pemilik produk. "Menunggu" berarti sudah ada di aplikasi tetapi belum disetujui; "Usulan/Perbedaan" berarti belum dibangun atau hanya dilaporkan. Rincian teks ada di tabel di bawahnya.

| # | Butir | Status | Di mana | Tindakan yang dimohon |
| --- | --- | --- | --- | --- |
| 1 | Kelola pengguna: teks validasi formulir | Menunggu persetujuan | Layar Pengguna | Tidak perlu tindakan |
| 2 | Kelola pengguna: toast dan galat simpan | Menunggu persetujuan | Layar Pengguna | Tidak perlu tindakan |
| 3 | Kelola pengguna: teks audit ("Pengguna ditambah…", "Pengguna … diubah…", "PIN … dibuka kuncinya") dan subjudul Log audit | Menunggu persetujuan | Audit | Tidak perlu tindakan |
| 4 | Kelola pengguna: catatan dan label di formulir | Menunggu persetujuan | Layar Pengguna | Tidak perlu tindakan |
| 5 | Baris peran Manajer dengan jadwal "-" | Usulan, menunggu persetujuan | Layar Pengguna | Setujui; tidak ada UI untuk menambah manajer |
| 6 | Aksesibilitas papan ketik (Escape menutup formulir, `<main>`, `<h1>`, fokus wilayah gulir, `aria-modal`); tanpa teks baru | Menunggu persetujuan | Menu, Pengguna, semua layar | Setujui |
| 7 | Catatan "Data contoh untuk prototipe." tidak ditampilkan di Owner | Dilaporkan | Owner HP | Konfirmasi |
| 8 (selesai T5) | Toast saat jaringan berganti ("Mode offline: transaksi disimpan…", "N transaksi berhasil disinkronkan ke server.", "Koneksi kembali online.") ada di desain (tombol simulasi) tetapi tidak di aplikasi nyata | Perbedaan desain, belum dibangun | Bilah atas | Putuskan apakah muncul pada perubahan jaringan nyata |
| 9 | Baris merah rincian Riwayat "Void: {alasan} · disetujui {nama}" ada di desain lama; tidak ada di desain terbaru dan tidak dibangun (dijaga tes `kebersihan-desain.test.ts`) | Selesai: tidak dibangun | Riwayat | Tidak perlu tindakan |
| 10 | Pilihan lebar kertas struk 58/80 mm | Dibangun di layar Pengaturan (T1) | Pengaturan | Tidak perlu tindakan |
| 11 | Nama pelanggan di struk/rincian ("· Pelanggan: …") ada di prototipe desain padahal fitur pelanggan ditiadakan | Perbedaan desain, tidak dibangun | Riwayat | Konfirmasi tetap ditiadakan |
| 12 | **Beranda dan perangkat pemilik landscape.** Perangkat pemilik (HP Android terpasang sebagai PWA, manifest `orientation: landscape`) memakai layout tablet. Menu "Beranda" (label dan ikon baru) ada paling atas dan hanya untuk pemilik/manajer di perangkat pemilik; isinya layar Owner HP (laporan dari server, void menunggu persetujuan). Perangkat pemilik kini ikut menarik data gerai (`/sync/pull` tidak lagi menolak perangkat pemilik) agar Riwayat, Ringkasan, dan Audit berisi. Lebar < 768 px di tab biasa tetap satu layar Owner. Menu samping bisa digulir di layar pendek. | Disetujui pengguna (permintaan langsung) | Seluruh aplikasi pemilik | Tidak perlu tindakan |
| 13 | **Penjualan "perlu ditinjau".** Penjualan yang shift-nya hilang (buka shift ditolak) atau sudah tertutup tetap diterima server; server memberi bendera `shift_missing`/`shift_closed` pada `transactions.flags` dan mencatat audit "Penjualan #N (Rp…) diterima tanpa shift yang dikenal, perlu ditinjau" / "…diterima setelah shiftnya ditutup, perlu ditinjau". Desain tidak punya penanda di Riwayat/Beranda, jadi tidak ada penanda baru di sana; satu-satunya tampilan adalah dua baris audit baru (teks di luar desain). | Teks audit disetujui 2026-12-15; penanda di Riwayat/Beranda menunggu desain | Audit | Setujui teks audit; putuskan apakah desain perlu penanda di Riwayat |
| 14 | **Cetak struk lewat peramban (cadangan non-BLE).** Tombol "Cetak struk" yang sudah ada mencoba printer Bluetooth BLE dulu; bila gagal atau tidak ada, toast yang sudah ada tampil dan dialog cetak peramban (`window.print()`) dibuka dengan struk lebar 58/80 mm sesuai Pengaturan (CSS `@media print`, margin halaman 0 sehingga tanpa header/footer, font monospasi, isi sama dengan struk desain). Tidak ada tombol atau teks baru. Berbagi struk sebagai berkas/teks ke aplikasi cetak (mis. RawBT) tidak dibangun: butuh tombol baru di luar desain; WhatsApp tetap satu-satunya jalur berbagi. | Disetujui 2026-12-15 | Jual (dialog sukses), Riwayat (struk) | Putuskan apakah tombol "Bagikan struk" perlu ditambahkan ke desain |
| 15 | **Penyimpanan perangkat penuh saat menyimpan penjualan.** Bila IndexedDB menolak tulis (kuota), transaksi lokal dibatalkan seluruhnya (keranjang dan dialog bayar tetap) dan toast tampil: "Penyimpanan perangkat penuh. Penjualan belum tersimpan. Kosongkan ruang di tablet, lalu coba lagi."; galat lain: "Penjualan belum tersimpan. Coba lagi." Desain tidak punya teks ini. | Disetujui 2026-12-15 | Jual (dialog bayar) | Tidak perlu tindakan |
| 16 | **Halaman pemasaran `apps/landing`.** Paket statis terpisah dari PWA (anggaran bundle dan service worker PWA tidak tersentuh). Berisi: hero dengan tablet kasir interaktif dan latar pola titik, kontur `<canvas>` sage `#B8C7BE` (30 fps, berhenti saat tersembunyi atau gerak dikurangi), cahaya lembut di belakang tablet, dan dua lencana melayang (hormati `prefers-reduced-motion`); nama usaha pada pratinjau memakai \"Usaha Anda\" agar netral bagi toko, warung, dan kedai; tiga langkah tersemat (Jual dengan lembar modifier mini, Shift/kas/void dengan PIN dan log audit, Ringkasan pemilik berlabel \"data contoh\") yang memakai `cart.ts` aplikasi dan `cartTotals`/`cashDiff` dari `@laci/shared`; slider \"Sinyal putus vs online\" (gambaran alur, belum diuji di server nyata); konfigurator struk 58/80 mm dan perangkat (Tablet Kasir lanskap, HP Pemilik potret; kasir tidak pernah di HP). Palet batu hangat `#F5F3EE`, pita gelap `#13221D`, tinta `#141C19`, aksen aplikasi `#0B6E4F`; font Plus Jakarta Sans dan JetBrains Mono. Bukan layar aplikasi; tanpa mode gelap, stok, pelanggan, testimoni, atau tautan ke repo privat. Teks memakai bahasa pemilik usaha (tanpa istilah teknis); bagian Spesifikasi dihapus dan diganti penutup \"Siap rapikan meja kasir Anda?\" dengan tombol \"Chat via WhatsApp\" (nomor dari `VITE_WHATSAPP_NUMBER`, bawaan tautan `wa.me/628XXXXXXXXXX` sampai nomor diisi) dan tombol \"Coba Demo di Atas\"; catatan status \"Versi pratinjau\" tetap di footer. | Disetujui pengguna (permintaan langsung) | `apps/landing` | Tidak perlu tindakan |

| Tambahan | Teks atau perilaku | Alasan |
| --- | --- | --- |
| Layar Pengaturan (T1; desain terbaru) | Identitas gerai, rekening, QRIS statis, lebar kertas, kartu "Keamanan akun pemilik"; teks galat dan label mengikuti desain; teks yang tidak ada di desain (toast/galat simpan jaringan, audit "Pengaturan gerai diubah: …" dengan rekening dimasker ••••7890) menunggu persetujuan | Pemilik mengatur gerai sendiri dan kasir offline tetap punya data bayar |
| Pemulihan PIN pemilik (T3) | Dialog dan layar masuk sesuai desain; audit "Kode pemulihan PIN pemilik dibuat/dibuat ulang", "PIN pemilik dipulihkan", "PIN pemilik diatur ulang oleh penyedia" (menunggu persetujuan; tanpa kode atau PIN); karena aplikasi tidak punya layar pembuatan PIN saat aktivasi, kode pertama dicetak CLI `tenant:create` | Pemilik tidak terkunci permanen |
| CLI penyedia `pnpm admin` (T4) | Alat penjual, bukan layar; tanpa pendaftaran mandiri | Pengganti sementara bagi layar yang tidak ada di desain |
| Pemberitahuan lebar layar | "Gunakan tablet atau layar yang lebih lebar untuk kasir." pada lebar < 768 px untuk kasir | Kasir v1 hanya tablet |
| Penguncian PIN | 5 salah berturut-turut mengunci akun 5 menit; selama terkunci teks berubah menjadi hitung mundur "Terlalu banyak percobaan. Coba lagi dalam 04:32." (MM:SS, diperbarui tiap detik; disetujui pemilik produk) dan tombol angka dinonaktifkan dengan warna lebih gelap/abu (pemilik/manajer: sisa waktu dari server, `retryAfterSec` pada 423); pemilik dapat membuka kunci (sementara lewat CLI) | PIN 4 digit mudah ditebak |
| Masuk pemilik hanya online (disetujui pemilik produk) | "Masuk sebagai pemilik memerlukan koneksi internet." di area galat layar masuk bila server tidak terjangkau; teks yang sama dipakai sebagai toast bila Setujui/Tolak void dikirim tanpa koneksi (disetujui pemilik produk) | PIN pemilik diverifikasi server |
| Sesi pemilik berakhir (disetujui pemilik produk) | "Sesi pemilik berakhir. Masuk kembali dengan PIN." di layar masuk setelah bukti PIN kedaluwarsa atau ditolak server | Token bukti PIN berumur pendek |
| Indikator Online/Offline di HP pemilik (disetujui pemilik produk) | Pil "Online"/"Offline" di header Owner mengikuti deteksi koneksi sungguhan dan tidak dapat diketuk; di desain pil itu tombol simulasi. Kartu void yang sudah diputuskan tetap tampil 24 jam terakhir (desain hanya menampilkan keputusan sesi berjalan) | Prototipe memakai simulasi |
| Sesi kasir bertahan setelah muat ulang (diminta pemilik produk) | ID kasir dan layar disimpan di perangkat (`localStorage` `laci.session`); dipulihkan hanya bila kasir aktif dan shiftnya masih berjalan di laci ini, dihapus saat keluar manual, tutup shift, atau bukti PIN ditolak. Pemilik dan manajer tidak pernah disimpan (bukti PIN hanya di memori) | Mode desktop/mobile di Chrome Android dan pembaruan PWA otomatis memuat ulang halaman |
| Notifikasi push void baru (disetujui pemilik produk) | Notifikasi sistem di HP pemilik/manajer: judul "Void baru menunggu persetujuan", isi "Kedai Pelita: 1 permintaan menunggu." (nama gerai dan jumlah menunggu; tanpa nominal, nama kasir, alasan, atau tombol aksi). Mengetuknya hanya membuka aplikasi; menyetujui tetap lewat PIN | Pemilik perlu tahu void baru tanpa membuka aplikasi |
| Baris pengaturan notifikasi di HP pemilik (disetujui pemilik produk) | Baris "Aktifkan pemberitahuan void" dengan tombol "Aktifkan" di bawah judul Ringkasan bisnis (tampil bila izin belum diminta); bila izin ditolak: "Pemberitahuan diblokir. Aktifkan lewat pengaturan situs di peramban." Izin hanya diminta setelah ketukan pemilik | Izin notifikasi Android harus dari gestur pengguna |
| Kelola pengguna: teks validasi (menunggu persetujuan) | "Isi nama pengguna.", "Nama pengguna sudah dipakai." (tanpa membedakan huruf besar, juga terhadap pengguna nonaktif), "Isi jam dengan format JJ:MM, misalnya 07:00.", "Jam selesai harus setelah jam mulai.", "PIN harus 4 digit.", "PIN dan pengulangannya tidak sama.", "PIN terlalu mudah ditebak. Hindari 1234 atau empat angka yang sama." (1234, 4321, empat angka sama; diperiksa juga di server), "Tutup shift {nama} terlebih dahulu sebelum menonaktifkan." | Teks mengikuti prototipe Main.dc.html; dicatat di sini karena belum disetujui secara tertulis |
| Kelola pengguna: toast dan galat simpan (menunggu persetujuan) | "Pengguna disimpan."; "PIN {nama} dibuka. Silakan masuk kembali."; "PIN belum dibuka. Pastikan perangkat online, lalu coba lagi."; "Pengguna belum tersimpan. Pastikan perangkat online, lalu coba lagi." (offline, galat server, atau kode galat tak dikenal) | Penyimpanan dan buka kunci hanya online dengan bukti PIN pemilik |
| Kelola pengguna: audit (menunggu persetujuan) | "Pengguna ditambah: {nama} (Kasir, {jadwal})"; "Pengguna {nama lama} diubah: nama X menjadi Y, jadwal A menjadi B, PIN diatur ulang, diaktifkan kembali/dinonaktifkan" atau "tanpa perubahan"; "PIN {nama} dibuka kuncinya". Tidak pernah memuat PIN. Subjudul Log audit: "Login, shift, kas, perubahan menu dan pengguna, dan pembatalan transaksi tercatat permanen dan tidak dapat diubah." | Setiap perubahan pengguna tercatat permanen |
| Kelola pengguna: catatan dan label di formulir (menunggu persetujuan) | "Pemilik selalu memiliki akses penuh. Jadwal shift tidak berlaku."; "Kasir masih dapat masuk di luar jadwal, tetapi kejadian itu tercatat di log audit."; "PIN tidak dapat dilihat lagi. Jika lupa, atur ulang PIN baru."; "Berikan PIN langsung kepada yang bersangkutan. PIN disimpan dalam bentuk acak dan tidak dapat dilihat lagi, termasuk oleh pemilik."; label jadwal "Atur sendiri" disimpan sebagai "Khusus JJ:MM–JJ:MM"; catatan kaki daftar tentang pengguna tidak dihapus | Sesuai prototipe |
| Kelola pengguna: baris peran Manajer (usulan, menunggu persetujuan) | Peran manajer dicadangkan tanpa UI. Bila ada, barisnya tampil dengan keterangan "Manajer" dan jadwal "-" (desain hanya memodelkan Pemilik dan Kasir); tombol Ubah tetap bisa mengganti nama, jadwal, dan PIN, tetapi tidak ada jalan menambah manajer | Menghindari baris rusak di data nyata |
| Tautan aktivasi perangkat | Satu rute teknis sekali pakai yang membuka layar masuk, tanpa layar baru | Perangkat harus terikat sebelum layar masuk muncul |
| Font dihosting sendiri | Tampilan tidak berubah | Desain memuat font dari CDN; aplikasi harus jalan offline |
| Layar masuk di lebar < 768 px | Kolom PIN turun di bawah daftar nama (flex-wrap) | Pemilik perlu masuk di HP, sedangkan desain layar masuk hanya untuk tablet |
| Perangkat belum diaktifkan | Layar kosong, tanpa teks | Tidak ada layar di desain; kegagalan aktivasi hanya di konsol |
| Kegagalan unggah foto menu (disetujui pemilik produk) | "Foto harus berformat JPG atau PNG." bila berkas bukan JPG/PNG | Desain hanya punya "Ukuran foto maksimal 2 MB." |
| Hapus menu (disetujui pemilik produk 14 Des 2026, termasuk teks dialog dan galat) | Tombol "Hapus menu" (merah) di formulir Ubah menu, untuk semua menu termasuk menu bawaan dan yang pernah terjual, hanya online. Dialog "Hapus menu?": "{nama} akan dihapus dari daftar menu dan layar Jual. Riwayat transaksi lama tidak berubah. Menu yang sudah terhapus tidak dapat dikembalikan. Penghapusan tercatat di log audit." dengan tombol "Batal" dan "Ya, hapus"; toast "Menu dihapus."; galat "Menu belum terhapus. Pastikan perangkat online, lalu coba lagi."; audit "Menu dihapus: {nama}, {harga}, kategori {kategori}" | Menu bawaan dari seed harus bisa dibuang agar satu produk dipakai semua UMKM. Transaksi dan struk lama tidak berubah karena `transaction_items` menyalin nama dan harga (tanpa kunci asing ke `products`). Baris `products` dihapus permanen, jurnal perubahan `delete`, foto dibuang |
| Void yang sudah disetujui tidak tampil di Beranda (permintaan pemilik produk 14 Des 2026) | Pada bagian "Void menunggu persetujuan" di layar Owner, kartu void yang disetujui langsung hilang; yang ditolak tetap tampil dengan status "Ditolak · {jam} · transaksi tetap aktif" selama 24 jam. Teks tidak berubah | Desain prototipe menyisakan kartu "Void disetujui" sehingga daftar menumpuk. Void yang disetujui tetap terlihat di menu Riwayat (transaksi berstatus void) dan di audit; server hanya mengirim void menunggu dan void ditolak < 24 jam |
| Void disetujui hilang dari Beranda (diminta pemilik produk 14 Des 2026) | Di bagian "Void menunggu persetujuan" pada Beranda/Owner, void yang sudah disetujui langsung tidak ditampilkan lagi (tanpa kartu berstatus "Void disetujui"). Void yang ditolak tetap tampil dengan status "Ditolak" selama 24 jam. Catatan void disetujui tetap ada di menu Riwayat ("Void disetujui") | Desain menahan kartu keputusan 24 jam sehingga Beranda menumpuk; riwayat void sudah punya tempat di Riwayat. Server tidak lagi mengirim void berstatus disetujui di `/reports/owner` |
| Kegagalan simpan menu (disetujui pemilik produk) | "Menu belum tersimpan. Pastikan perangkat online, lalu coba lagi." (offline atau galat server); (batas paket sudah dihapus; pesan itu tidak dipakai lagi) "Batas paket tercapai: maksimal 50 produk." | Edit master data hanya online; desain tidak punya teks kegagalan |
| Gagal cetak struk (disetujui pemilik produk) | Toast "Struk belum tercetak. Periksa sambungan printer Bluetooth, lalu coba lagi."; label tombol tidak berubah | Desain hanya memodelkan cetak yang selalu berhasil; kegagalan printer nyata harus diberi tahu |
| Layar Owner tanpa catatan "Data contoh untuk prototipe." | Catatan kaki itu tidak ditampilkan | Teks itu khusus prototipe; angka di aplikasi dihitung dari data nyata (dilaporkan kepada pemilik produk) |
| Aksesibilitas papan ketik dan semantik (menunggu persetujuan; tanpa teks baru, tanpa perubahan tampilan) | Tombol Escape menutup formulir menu dan formulir pengguna; wilayah gulir Riwayat dan Ringkasan dapat difokus; area isi memakai `<main>`; nama usaha dan judul layar masuk memakai `<h1>`; `aria-modal` pada dialog | Pemeriksaan axe-core (`docs/AKSESIBILITAS.md`) |

### 9.4 Ketidakkonsistenan dalam desain

- (Selesai) Teks dialog void kini "mengajukan pembatalan (void)"; titik ganda catatan tutup shift juga sudah diperbaiki di desain.
- Prototipe tidak memverifikasi nilai PIN pada pengajuan void. Implementasi memverifikasi PIN kasir yang sedang masuk (sesuai PRD).
- Rentang jam grafik "Omzet per jam" di prototipe tetap 07 sampai 14. Keputusan: implementasi memakai jam pertama transaksi atau 07 (mana yang lebih awal) sampai jam berjalan.

## 10. Risiko dan catatan

| Risiko | Dampak | Penanganan |
| --- | --- | --- |
| Sinkronisasi menghasilkan data ganda atau hilang | Kehilangan kepercayaan | Mutasi idempoten, ID klien, uji kekacauan sebelum pilot |
| Printer Bluetooth tidak stabil | Struk gagal di jam sibuk | Spike irisan 0, cetak ulang satu ketukan, cadangan WhatsApp |
| Antrean tahan hilang saat kasir keluar | Pesanan tertahan hilang | Persis desain atas keputusan; ditinjau setelah umpan balik pengguna nyata |
| PIN lokal dapat ditebak bila perangkat dikuasai | Akses tidak sah di perangkat itu | KDF lambat, penguncian, pencabutan token |
| Banyak layar P0 PRD belum didesain | Rilis publik tertahan | Daftar "Menunggu desain"; irisan 0 sampai 14 tidak bergantung padanya |
| Kesesuaian visual belum bisa diperiksa otomatis | Penyimpangan kecil lolos | Daftar periksa gaya terhitung; tangkapan layar di `docs/design/screens/` |
| Anggaran Rp500 ribu per bulan | Pilihan hosting terbatas | Satu VM atau PaaS kecil; tinjau setelah ada pelanggan |
| Tinjauan UU PDP | Hambatan rilis publik | Tinjauan sebelum rilis publik; data pelanggan minimum |

## 11. Pertanyaan terbuka

Tidak ada yang memblokir irisan 0 sampai 3.

1. **Pembukaan kunci PIN oleh pemilik** tidak punya layar; sementara lewat CLI. Perlu desain bila pemilik harus membukanya sendiri.
2. **Awalan laci pada nomor transaksi** (keputusan putaran 2 nomor 9): format awalan (misal `A1-#1031`) belum ditentukan desain.
3. **Penyedia QRIS dan langganan** belum dipilih; berdampak pada konfirmasi otomatis dan penagihan.
4. **Harga jual sekali jadi dan pembiayaan dukungan purnajual** serta **perlu PPN untuk PKP di v1** (pertanyaan terbuka PRD) tetap belum terjawab.
