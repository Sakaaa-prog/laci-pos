# Penerapan produksi (irisan 25)

Satu server (VPS) menjalankan empat wadah: `db` (PostgreSQL 16), `migrate` (sekali jalan), `api` (Hono), dan `web` (Caddy: menyajikan PWA, meneruskan rute API, HTTPS otomatis). Berkas: `infra/Dockerfile.api`, `infra/Dockerfile.web`, `infra/Caddyfile`, `infra/docker-compose.yml` (pengembangan), `infra/docker-compose.prod.yml` (produksi), `.env.example`.

Langkah persis dari VPS kosong sampai hidup: `docs/STAGING-CHECKLIST.md`.

Status verifikasi: sintaks YAML compose dan workflow diperiksa (2026-12-15: `yaml.safe_load` dan `bash -n` pada skrip; tidak ada Docker, `shellcheck`, atau `caddy` di mesin pengembang); `pnpm install --frozen-lockfile --filter @laci/api...` pada manifes saja berhasil di luar Docker. Mesin pengembang tidak punya Docker atau Caddy, jadi **build image, `caddy validate`, dan jalan di server sungguhan belum diuji**. Lakukan di staging sebelum pilot.

## 1. Variabel lingkungan

Salin `.env.example` ke `.env` (sudah diabaikan git; jangan di-commit).

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | ya | Pembuat basis data di wadah `db`. Sandi kuat dan acak. |
| `DATABASE_URL` | ya | Contoh `postgres://laci:<sandi>@db:5432/laci`. Peran ini harus pemilik skema dan boleh `CREATE ROLE` serta `SET ROLE laci_app` (migrasi membuat `laci_app` untuk RLS per tenant). Sandi dengan karakter khusus harus di-URL-encode. |
| `PORT` | tidak | Bawaan 8787 (di dalam wadah). |
| `CORS_ORIGIN` | disarankan | Asal PWA, mis. `https://laci.contoh.id`. Bila kosong di produksi API tidak mengizinkan asal lain (PWA satu domain lewat Caddy tidak butuh CORS); di luar produksi terbuka (`*`). |
| `APP_URL` | untuk CLI | Alamat publik PWA, dipakai tautan aktivasi dari CLI penyedia (`pnpm admin`). |
| `OPS_TOKEN` | opsional | Mengaktifkan `/ops/metrics` (`Authorization: Bearer`). Rute ini tidak diteruskan Caddy; akses dari dalam server. `openssl rand -hex 32`. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | opsional | Notifikasi push void. Ketiganya harus terisi, kalau tidak push mati. Buat: `docker compose -f infra/docker-compose.prod.yml run --rm api pnpm vapid`. Kunci privat hanya di `.env`. `VAPID_SUBJECT` berupa `mailto:` kontak operator. Mengganti kunci membuat semua langganan lama tidak berlaku (pengguna mengaktifkan ulang). |
| `STORAGE_DRIVER`, `OBJECT_DIR`, `S3_*` | opsional | Penyimpanan foto menu: `local` (bawaan, volume `laci-objects`) atau `s3`. Untuk `s3` wajib `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`; `S3_REGION` (R2: `auto`), `S3_ENDPOINT` (R2/MinIO; kosong untuk AWS), `S3_FORCE_PATH_STYLE`. Bucket tetap privat: foto disajikan API lewat `/media`. Kunci akses cukup izin baca, tulis, hapus pada bucket itu. Konfigurasi kurang membuat API gagal start. Foto lama di folder lokal tidak dipindahkan otomatis; salin isi `OBJECT_DIR` ke bucket dengan kunci objek yang sama bila beralih. |
| `SITE_ADDRESS` | ya | Nama domain (Caddy mengurus sertifikat) atau `http://localhost:8080` untuk uji lokal. |

## 2. HTTPS

- Arahkan DNS A/AAAA domain ke server, buka port 80 dan 443, isi `SITE_ADDRESS=laci.contoh.id`. Caddy memperoleh dan memperbarui sertifikat sendiri; volume `caddy-data` menyimpannya (jangan dihapus agar tidak terkena batas penerbitan).
- PWA, service worker, dan notifikasi push hanya berfungsi lewat HTTPS (kecuali `localhost`).
- Caddy menimpa `X-Forwarded-For` dengan alamat klien sebenarnya; pembatas laju API membacanya. Jangan menaruh proxy lain di depan Caddy tanpa mengatur `trusted_proxies`.
- Caddy menambah header HSTS, CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`. Rute `/ops` dan `/__dev` tidak diteruskan.

## 3. Urutan penerapan pertama

```
cp .env.example .env      # isi nilai, terutama sandi dan SITE_ADDRESS
docker compose -f infra/docker-compose.prod.yml --env-file .env up -d --build
```

Compose menjalankan: `db` sehat, lalu `migrate` (`pnpm migrate`, menerapkan migrasi 0000 dan seterusnya sekali dan dicatat; aman diulang), lalu `api`, lalu `web`. Cek: `curl -s https://<domain>/health` (dari dalam server juga `/health/live` dan `/health/ready`, lihat `docs/RUNBOOK.md`).

Membuat pelanggan pertama (Laci dijual sekali jadi; tidak ada pendaftaran mandiri, paket, atau tagihan; pelanggan dibuat penjual lewat CLI):

```
docker compose -f infra/docker-compose.prod.yml run --rm api pnpm admin tenant:create --name "Kedai Anda" --owner-name "Nama Pemilik"
docker compose -f infra/docker-compose.prod.yml run --rm api pnpm admin          # daftar perintah lain
```

Keluarannya memuat PIN awal dan kode pemulihan pemilik (hanya sekali) serta tautan aktivasi HP pemilik. Langkah lengkap ada di `docs/RUNBOOK.md` bagian "Menyiapkan pelanggan baru".

Perintah `seed` hanya untuk pengembangan; jangan dijalankan di produksi (PIN contoh diketahui umum).

## 4. Pembaruan

1. Cadangkan dulu (bagian 5).
2. `git pull`, lalu `docker compose -f infra/docker-compose.prod.yml --env-file .env up -d --build`. Wadah `migrate` berjalan sebelum `api` baru.
3. Cek `/health` dan satu penjualan uji. PWA di perangkat memperbarui dirinya lewat service worker pada pembukaan berikutnya.

Migrasi hanya maju (tanpa skrip turun). Tulis migrasi yang kompatibel mundur (tambah kolom, jangan hapus atau ganti nama sekaligus) agar versi aplikasi sebelumnya masih jalan.

## 5. Cadangan

- `DATABASE_URL=... [KEEP_DAYS=14] infra/backup.sh /jalur/cadangan` (berkas berizin 0600; `KEEP_DAYS` menghapus cadangan lebih tua setelah yang baru berhasil) menghasilkan `laci-<UTC>.dump` dan `.sha256` (butuh `pg_dump` di mesin yang menjalankannya; dari wadah: `docker compose -f infra/docker-compose.prod.yml exec -T db pg_dump -Fc -U laci laci > laci.dump`).
- Jadwalkan harian lewat cron dan salin ke luar server (objek penyimpanan terpisah). Simpan juga volume `laci-objects` (foto) bila `STORAGE_DRIVER=local`.
- Uji pemulihan berkala: `SOURCE_URL=... ADMIN_URL=... infra/restore-check.sh laci-....dump` (memulihkan ke basis data sementara dan membandingkan jumlah baris tabel inti).
- Pemulihan sungguhan: hentikan `api`, buat basis data kosong, `pg_restore --no-owner -d laci laci.dump`, jalankan `migrate`, nyalakan `api`.

## 6. Rollback

- **Kode tanpa migrasi baru:** `git checkout <commit-sebelumnya>` lalu `up -d --build`.
- **Dengan migrasi baru:** karena migrasi hanya maju, rollback aman hanya bila migrasi bersifat tambahan; jalankan versi lama di atas skema baru. Bila skema harus dibatalkan, pulihkan cadangan yang diambil sebelum pembaruan (kehilangan data sejak cadangan; perangkat kasir mengirim ulang transaksi tertunda secara idempoten setelah pulih).
- Perangkat kasir offline-first, jadi penjualan selama server mati tidak hilang; sinkron berlanjut saat server kembali.

## 7. CI

`.github/workflows/ci.yml` menjalankan `pnpm check` (lint, typecheck, tes unit, build) tanpa rahasia dan tanpa e2e. E2E dijalankan lokal (`E2E_API_PORT=8801 E2E_WEB_PORT=4801 E2E_DEV_PORT=5801 pnpm e2e --workers=1`).
