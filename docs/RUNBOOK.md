# Runbook operasional

Untuk operator server Laci (satu orang). Perintah memakai compose produksi: `docker compose -f infra/docker-compose.prod.yml --env-file .env`, disingkat `dc`. Belum diuji di server nyata (lihat `docs/DAFTAR-MENUNGGU.md`); periksa tiap perintah sekali di staging.

## 1. Mengamati keadaan

| Perlu | Perintah | Arti |
| --- | --- | --- |
| Proses hidup? | `curl -s localhost:8787/health/live` | `{"status":"live"}`; selalu 200 selama proses berjalan. |
| Siap melayani? | `curl -s -i localhost:8787/health/ready` | 200 `ready` bila basis data terjangkau (batas 2 dtk). 503 `not_ready` bila basis data mati/lambat; 503 `draining` saat server sedang menutup. Docker memakai ini untuk `HEALTHCHECK`. |
| Lama (kompatibel) | `curl -s localhost:8787/health` | 200 `ok` bila basis data menjawab, selain itu 503. |
| Log | `dc logs -f --tail=200 api` | Satu baris JSON per kejadian. |
| Metrik | `curl -s -H "Authorization: Bearer $OPS_TOKEN" localhost:8787/ops/metrics` | Lihat bagian 4. Rute `/ops` tidak diteruskan Caddy: jalankan dari dalam server. |

### Log terstruktur

Tiap permintaan satu baris (matikan dengan `LOG_REQUESTS=0`):

```
{"ts":"2026-12-11T06:52:01.123Z","evt":"http.request","id":"<ID>","method":"POST","path":"/sync/push","status":200,"ms":42}
```

`id` juga dikembalikan klien di header `X-Request-Id`; klien boleh mengirim `X-Request-Id` sendiri (8 sampai 64 huruf/angka/`._-`), selain itu server membuat UUID. Galat dicatat dengan `evt` `http.error` atau `sync.push.error`/`sync.push.rejected` dan `id` yang sama. Log **tidak pernah** memuat isi permintaan, header, query, PIN, hash, atau token (diuji di `apps/api/src/operasional.test.ts` dan `hardening.test.ts`). Mencari satu kejadian: `dc logs api | grep '"id":"<ID>"'`.

### Penutupan rapi

`dc stop api`/`dc up -d` mengirim SIGTERM. Server menandai `draining` (readiness 503), berhenti menerima sambungan baru, menunggu permintaan berjalan sampai 10 detik, menutup kolam basis data, lalu keluar 0 (kode 1 bila terpaksa memutus sambungan atau penutupan gagal; terlihat di log `server.shutdown.*`). `stop_grace_period` compose 20 detik. Perangkat kasir tidak terganggu: antrean lokal dikirim ulang idempoten.

## 2. Membuka kunci

**Pemilik/manajer terkunci (5 PIN salah, 5 menit).** Kunci habis sendiri dalam 5 menit. Cepat: pemilik lain membuka lewat layar Pengguna, atau operator lewat SQL (peran pemilik skema):

```
dc exec db psql -U "$POSTGRES_USER" "$POSTGRES_DB" -c \
  "UPDATE users SET pin_failed_count = 0, locked_until = NULL, pin_unlocked_at = now() WHERE name = 'Hendra Wijaya' AND role = 'owner'"
```

Atau CLI: `dc run --rm api pnpm admin pin:unlock --user <USER_ID>` (menetapkan `pin_unlocked_at`; perangkat kasir membatalkan kunci lokal setelah sinkron berikutnya).

**Pemilik lupa PIN.** Jalur normal: pemilik memakai kode pemulihan sendiri (layar masuk, pilih pemilik, "Lupa PIN pemilik?"). Salah 5 kali mengunci pemulihan 15 menit untuk seluruh gerai (hitungan di server). Bila kode hilang, lihat "Pemilik lupa PIN dan kode hilang" di bawah.

**Kasir terkunci di satu tablet.** Kunci kasir lokal per perangkat. Pemilik: layar Pengguna → baris kasir → "Buka kunci" (tablet membatalkan kunci setelah menarik data ±15 detik).

**Perangkat dicabut/hilang.** `dc run --rm api pnpm admin device:revoke --device <DEVICE_ID>`; tautan aktivasi baru dengan `device:link`. Membuat tautan laci baru otomatis mencabut tablet laci sebelumnya.

## 2a. Pelanggan: menyiapkan dan menangani PIN pemilik hilang

Semua perintah dijalankan penjual di server atau laptop dengan akses basis data (`pnpm admin ...`; di produksi `dc run --rm api pnpm admin ...`). Tidak ada pendaftaran mandiri; Laci dijual sekali jadi, jadi tidak ada paket, kuota, atau tagihan yang diatur di sini.

### Menyiapkan pelanggan baru

1. Buat pelanggan: `pnpm admin tenant:create --name "Kedai Pelita" --owner-name "Hendra Wijaya"` (opsional `--owner-pin 4digit`, `--outlet-name`, `--timezone Asia/Makassar`, `--ttl menit`). Keluaran memuat ID, **PIN awal pemilik**, **kode pemulihan pertama**, dan **tautan aktivasi HP pemilik** (sekali pakai, berlaku 24 jam). PIN dan kode hanya tampil sekali: serahkan langsung kepada pemilik (tatap muka atau pesan terenkripsi), jangan disimpan di berkas atau grup chat, lalu bersihkan layar/riwayat terminal.
2. Buat tautan tablet kasir (perintah persisnya dicetak di keluaran langkah 1): `pnpm admin device:link --tenant T --outlet O --kind register --register R --name "Tablet kasir"`. Buka tautan di tablet (Chrome, lebar minimal 768 px); tautan hanya berlaku sekali. Satu laci terikat ke satu perangkat; tautan baru mencabut tablet laci sebelumnya.
3. Pemilik membuka tautan HP pemilik di HP-nya (pasang PWA), masuk dengan PIN awal, lalu di tablet: Pengguna → ganti PIN sendiri, Pengaturan → isi identitas gerai, rekening, dan QRIS, lalu "Buat kode pemulihan baru" dan simpan kode di tempat aman (kode pertama dari CLI otomatis tidak berlaku).
4. Periksa: `pnpm admin tenant:list` (status, perangkat aktif, pengguna).

### Nonaktifkan atau aktifkan pelanggan

`pnpm admin tenant:suspend --tenant T` (perangkatnya langsung ditolak server; data utuh) dan `pnpm admin tenant:activate --tenant T`. Penjualan yang sudah tersimpan di perangkat tetap aman dan terkirim setelah diaktifkan lagi.

### Pemilik lupa PIN dan kode pemulihan hilang

Pemulihan lewat layar hanya bila pemilik punya kode. Bila kode hilang, atur ulang lewat CLI **setelah memverifikasi identitas pemilik**. Verifikasi yang disarankan (lakukan semuanya, jangan lewat satu jalur saja):

1. Hubungi lewat nomor telepon yang tercatat saat penjualan (bukan nomor baru yang diberikan penelepon), atau minta panggilan video.
2. Minta bukti: nama usaha dan alamat gerai persis, tanggal pembelian atau bukti pembayaran, dan foto KTP pemilik dicocokkan dengan nama pemilik yang terdaftar.
3. Tanyakan hal yang hanya diketahui pemilik di gerai (mis. nama kasir, menu terlaris, tanggal terakhir aktivasi) dan cocokkan dengan data (`tenant:list`, layar Audit lewat pemilik lain bila ada).
4. Catat siapa yang diverifikasi dan bagaimana (di catatan penyedia, bukan di repo).
5. Jalankan: `pnpm admin owner:reset-pin --tenant T --konfirmasi-verifikasi` (opsional `--pin 4digit` dan `--user U` bila ada lebih dari satu pemilik). Tanpa `--konfirmasi-verifikasi` perintah menolak jalan. Akibatnya: PIN baru (acak bila tanpa `--pin`) hanya tampil sekali, kode pemulihan lama dihapus, kunci PIN direset, semua sesi pemilik dicabut, dan audit mencatat "PIN pemilik diatur ulang oleh penyedia" (tanpa PIN).
6. Serahkan PIN langsung kepada pemilik; minta pemilik masuk, mengganti PIN di layar Pengguna, dan membuat kode pemulihan baru di Pengaturan.

**Aturan wajib (disetujui pemilik produk 2026-12-15):**

- PIN pemilik **tidak pernah** diatur ulang hanya berdasarkan chat atau pesan teks (WhatsApp, SMS, email, atau sejenisnya), apa pun alasannya.
- Verifikasi minimal mencocokkan tiga hal: nama pemilik, nomor HP yang terdaftar, dan bukti identitas atau kedai (foto KTP atau foto kedai). Lebih baik lewat panggilan video atau telepon ke nomor yang terdaftar.
- Bila salah satu tidak cocok atau tidak bisa dibuktikan, tolak dan jangan jalankan `owner:reset-pin`.

**Jejak audit:** setiap pengaturan ulang oleh penyedia wajib tercatat di audit. Itu sudah otomatis lewat CLI (`owner:reset-pin` menulis "PIN pemilik diatur ulang oleh penyedia", tanpa PIN); jangan mengubah PIN lewat jalur lain (mis. SQL langsung) karena tidak meninggalkan jejak.

### Ekspor dan hapus data pelanggan

Dipakai saat pelanggan meminta salinan datanya, berhenti memakai Laci, atau meminta penghapusan (lihat `docs/hukum/KEBIJAKAN-PRIVASI.md`). Selalu **ekspor dulu**, serahkan ke pemilik yang sudah diverifikasi (sama seperti reset PIN), baru hapus bila diminta tertulis.

1. Ekspor: `DATABASE_URL=... pnpm admin tenant:export --tenant T --out ./ekspor/nama-pelanggan`. Hasil: satu CSV per tabel (gerai, laci, perangkat, pengguna, kategori, menu, shift, kas, transaksi, item, pilihan, void, audit, pengaturan), `transaksi.json` (transaksi lengkap dengan item) dan `manifest.json` (jumlah baris). PIN, hash PIN, kode pemulihan, token perangkat, dan langganan push **tidak** diekspor. Folder harus belum ada atau kosong; berkas berizin 0600. Sel teks yang diawali `=`, `+`, `-`, `@` diberi tanda kutip agar tidak dijalankan sebagai rumus di spreadsheet. Serahkan lewat kanal aman, lalu hapus salinan Anda.
2. Hapus permanen: `DATABASE_URL=... pnpm admin tenant:delete-data --tenant T --konfirmasi-nama-tenant "NAMA PERSIS" --ya-hapus-permanen`. Kedua bendera wajib; nama harus sama persis dengan yang tampil di `tenant:list`. Satu transaksi basis data: gagal berarti tidak ada yang terhapus. Foto menu dan QRIS di penyimpanan objek ikut dihapus (`STORAGE_DRIVER` dan kunci S3 harus terpasang di lingkungan CLI; kegagalan hapus objek dilaporkan, hapus manual). **Tidak dapat dibatalkan**; cadangan lama tetap memuat data sampai habis masa simpannya (catat di kebijakan retensi).
3. Kedua perintah tercatat di tabel `provider_audit` (waktu, id dan nama pelanggan, jumlah baris), yang tetap ada setelah data pelanggan hilang, hanya-tambah, dan tidak terbaca oleh peran aplikasi. Lihat: `psql "$DATABASE_URL" -c "SELECT at, tenant_name, action, meta FROM provider_audit ORDER BY at"`.
4. Setelah hapus, perangkat pelanggan akan mendapat 401; tablet yang masih menyimpan transaksi belum terkirim tidak dapat mengirimnya lagi. Pastikan semua perangkat sudah sinkron **sebelum** menghapus (`/ops/metrics`, antrean tertunda).

## 3. Memutar rahasia

Selalu: ubah nilai di `.env` (jangan di-commit), `dc up -d api` (compose membuat ulang wadah), cek `/health/ready`.

| Rahasia | Cara | Dampak |
| --- | --- | --- |
| `OPS_TOKEN` | `openssl rand -hex 32` | Hanya klien metrik yang perlu diperbarui. |
| Kunci VAPID | `dc run --rm api pnpm vapid`, tempel 3 nilai ke `.env` | Semua langganan push lama tidak berlaku; pemilik membuka aplikasi dan masuk lagi (pendaftaran ulang senyap bila izin masih ada). Notifikasi baru sampai itu terjadi tidak terkirim. |
| Sandi basis data | `ALTER ROLE laci PASSWORD '...'` di PostgreSQL, ubah `POSTGRES_PASSWORD` dan `DATABASE_URL` di `.env`, `dc up -d` | API mulai ulang singkat (sambungan lama putus; klien mengulang). Sandi dengan karakter khusus di-URL-encode. |
| Kunci S3/R2 (`S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY`) | Buat kunci baru di penyedia, ubah `.env`, `dc up -d api`, uji unggah foto, lalu hapus kunci lama | Tanpa henti bila kunci lama baru dihapus sesudah uji. Foto lama tetap karena kunci objek tidak berubah. |
| Penyimpanan lokal | Tidak ada rahasia; cadangkan volume `laci-objects`. | — |
| Token perangkat | Tidak diputar massal: cabut per perangkat (bagian 2). Sandi yang bocor di log tidak mungkin (tidak dicatat). | — |
| Sertifikat HTTPS | Diurus Caddy otomatis; bila gagal, lihat `dc logs web`. | — |

## 4. Membaca metrik

`/ops/metrics` (teks gaya Prometheus, sejak proses mulai; hilang saat mulai ulang):

| Metrik | Cara membaca |
| --- | --- |
| `laci_sync_batches_total` | Jumlah kumpulan sinkron yang diterima. Tidak naik saat jam sibuk = tablet tidak sampai ke server (jaringan/proxy). |
| `laci_sync_applied_total` / `_duplicate_total` | Mutasi baru / ulangan idempoten. Duplikat banyak = jawaban sering hilang di jaringan, bukan bug. |
| `laci_sync_rejected_total`, `laci_sync_rejected_reason_total{reason=...}` | Ditolak per alasan. `shift_not_found`: `shift.open` belum sampai; `register_mismatch`: perangkat memakai laci lain; lainnya lihat log `sync.push.rejected`. Naik terus = ada perangkat bermasalah. |
| `laci_sync_errors_total` | Galat server saat memproses sinkron (500). Harus 0; selidiki log `sync.push.error` dengan `id`. |
| `laci_http_rate_limited_total` | Permintaan ditolak batas laju (429). Lonjakan = perangkat berputar tanpa jeda atau serangan. |

Tidak ada pemantau bawaan; pasang pemeriksaan `/health/ready` dari luar (mis. layanan uptime) dan peringatan bila `laci_sync_errors_total` naik.

## 5. Memulihkan cadangan

Prosedur lengkap di `docs/DEPLOY.md` bagian 5. Ringkas:

1. Cadangan harian: `DATABASE_URL=... infra/backup.sh /srv/backups` (menghasilkan `.dump` dan `.sha256`); salin ke luar server; cadangkan juga volume `laci-objects` bila `STORAGE_DRIVER=local`.
2. Uji pemulihan berkala (tanpa menyentuh produksi): `SOURCE_URL=... ADMIN_URL=... infra/restore-check.sh <berkas.dump>`; keluar 1 bila jumlah baris tabel inti berbeda.
3. Pemulihan nyata: hentikan API (`dc stop api web`), buat basis data kosong, `pg_restore --no-owner --dbname=<url> <berkas.dump>`, jalankan migrasi (`dc run --rm migrate`), nyalakan API, periksa `/health/ready`.
4. Setelah pulih dari cadangan lama: tablet yang punya transaksi lebih baru mengirim ulang antreannya (idempoten); transaksi yang sudah tersinkron tetapi hilang dari cadangan **tidak** otomatis dikirim ulang oleh tablet (hanya antrean yang belum terkirim). Cek selisih nomor struk per laci dan catat sebagai insiden.

## 6. Penanganan insiden

### Server lambat

1. `curl -s -w '%{time_total}\n' -o /dev/null localhost:8787/health/ready` dan `dc logs api | grep http.request | tail -50` (kolom `ms`).
2. Basis data: `dc exec db psql ... -c "SELECT pid, now()-query_start AS lama, state, left(query,80) FROM pg_stat_activity WHERE state <> 'idle' ORDER BY 2 DESC"`. Kueri lama pada `transactions`/`audit_log`: periksa indeks (`outlet_id, business_date`), disk penuh (`df -h`), dan ukuran kolam (10 sambungan).
3. `laci_http_rate_limited_total` naik: ada klien berputar; cari `device` di log `sync.push.rejected` dan cabut/perbaiki perangkat itu.
4. Mulai ulang rapi: `dc restart api` (aman; klien mengulang idempoten).

### Sinkron macet (pil "Offline · n tertunda" tidak turun)

1. Tablet: pil menunjukkan jumlah tertunda. Cek jaringan tablet ke alamat PWA.
2. Server: `/health/ready` 200? Metrik `laci_sync_batches_total` naik saat tablet mengirim? Log `sync.push.rejected` dengan alasan.
3. `401 unauthorized` di log klien/proxy = perangkat dicabut atau token salah: aktivasi ulang (bagian 2).
4. `shift_not_found` (kini hanya untuk `cash.movement`): shift tidak ada di server. Penjualan (`sale.create`) tidak pernah ditolak karena shift hilang: server membuat shift pengganti tertutup (`conflict = true`), menandai transaksi `shift_missing` (atau `shift_closed` bila shift sudah tertutup) dan mencatat audit `sale_review`. Tinjau lewat `SELECT * FROM transactions WHERE flags && ARRAY['shift_missing','shift_closed']`. Kas masuk/keluar yang ditolak tetap perlu tindakan di tablet: jangan hapus data tablet, simpan salinannya dulu.
5. Antrean sangat besar (ribuan): biarkan; klien mengirim 50 per kumpulan, server menerima maks 100, laju terukur ±180 trx/dtk pada PGlite.

### Foto gagal unggah

1. Pesan di layar: "Foto harus berformat JPG atau PNG." atau "Ukuran foto maksimal 2 MB." = masalah berkas (batas 2 MB, JPG/PNG).
2. "Menu belum tersimpan. Pastikan perangkat online…" = offline atau galat server: lihat log `http.error`/`menu` dengan `id`.
3. Penyimpanan S3/R2: periksa `S3_*` (bucket, endpoint, kunci), jam server (SigV4 sensitif waktu: `date -u`), izin kunci (baca/tulis/hapus). API gagal start bila konfigurasi S3 kurang. Penyimpanan lokal: volume `laci-objects` penuh atau tidak dapat ditulis (`dc exec api ls -ld /data/objects`).
4. Foto tidak tampil di tablet padahal tersimpan: rute `/media/...` di Caddy; cek cache service worker (foto di-cache selamanya per kunci, jadi kunci baru dipakai tiap unggah).

### Push tidak terkirim

1. HP pemilik: baris "Aktifkan pemberitahuan void" masih ada = izin belum diminta; "Pemberitahuan diblokir…" = izin ditolak di pengaturan situs Chrome.
2. Server: VAPID lengkap? Log awal memuat peringatan "Notifikasi push mati: VAPID_… belum diatur lengkap" bila tidak. `GET /push/key` (dengan token perangkat) menjawab 404 bila fitur mati.
3. Langganan kedaluwarsa (404/410 dari layanan push) dihapus otomatis; pemilik masuk lagi untuk mendaftar ulang. Setelah rotasi VAPID semua langganan lama tidak berlaku (bagian 3).
4. Anti-banjir: hanya satu notifikasi per 10 detik per gerai (disengaja); kartu void tetap tampil di aplikasi.
5. Layanan push Google (FCM) butuh HP berinternet; HP dengan hemat daya agresif bisa menunda notifikasi.

### Disk penuh / basis data tidak mau naik

`df -h`, `dc logs db`. Kosongkan dulu cadangan lama di volume yang sama; jangan hapus berkas volume basis data. Pulihkan dari cadangan (bagian 5) hanya bila data rusak.

### Setelah insiden

Catat waktu, gejala, `id` permintaan terkait, tindakan, dan akar masalah di `docs/PROGRESS.md` atau catatan operator; tambah tes bila bug.
