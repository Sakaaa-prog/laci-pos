# Kebijakan keamanan

## Melaporkan kerentanan

Jangan membuka isu publik untuk kerentanan. Laporkan secara privat kepada pemilik repositori lewat fitur "Report a vulnerability" (Security > Advisories) di GitHub, atau hubungi pemilik langsung. Sertakan langkah mereproduksi, dampak, dan versi (commit). Kami berusaha menanggapi dalam 7 hari. Data pelanggan atau rahasia tidak boleh dilampirkan.

## Rahasia

- Tidak ada rahasia di repositori. `.env` dan `.env.*` diabaikan git; hanya `.env.example` (tanpa nilai rahasia) yang ikut.
- Kunci VAPID privat, sandi basis data, `OPS_TOKEN`, dan kunci S3 hanya di lingkungan server.
- PIN tidak pernah disimpan, dicatat, atau dikirim balik: server menyimpan hash argon2id (`pin_secret`); perangkat kasir menyimpan hash PBKDF2 berbeda untuk login offline.
- Data contoh (PIN 1111, 2222, 9999) hanya untuk pengembangan; CLI `seed` menolak jalan di produksi.

## Model keamanan ringkas

- Token perangkat di header `Authorization` (bukan cookie); tindakan pemilik wajib bukti PIN (`X-Laci-Auth`) berumur pendek dan dicabut saat keluar.
- Isolasi tenant lewat RLS PostgreSQL (`laci_app` + `app.tenant_id`), diuji lintas tenant.
- Log audit hanya-tambah di tingkat basis data (pemicu dan pencabutan hak).
- Pembatasan laju, batas ukuran isi permintaan 3 MB, header keamanan (CSP, HSTS, nosniff), CORS dibatasi di produksi.
- Rute pengembangan `/__dev` hanya ada di server memori dan hanya dapat dipanggil dari localhost.

## Tinjauan keamanan lanjutan (2026-12-15)

| Area | Temuan | Status |
| --- | --- | --- |
| Pembatas laju | Aktivasi dibatasi per IP memakai entri **pertama** `X-Forwarded-For`, yang dikirim klien dan bisa dipalsukan untuk menghindari batas. | Diperbaiki: memakai entri terakhir (ditulis Caddy). Tes `isolasi.test.ts`. |
| Pembatas laju | PIN (`/auth/pin`, `/recovery/recover`) 30 per menit per perangkat, ditambah kunci 5 salah (5 menit) dan kunci pemulihan 15 menit; tindakan tulis pemilik 120 per menit; perangkat umum 1.200 per menit; aktivasi 20 per menit per IP. Pembatas di memori satu proses. | Memadai untuk satu server; pindah ke penyimpanan bersama bila API diskalakan keluar. |
| Token `OPS_TOKEN` | Dibandingkan dengan `!==` (bocor waktu secara teori). | Diperbaiki: perbandingan waktu-tetap lewat hash. |
| Header | API: nosniff, CSP `default-src 'none'`, referrer none, HSTS (produksi). Caddy: HSTS, CSP ketat untuk PWA, X-Frame-Options DENY, Permissions-Policy. `style-src 'unsafe-inline'` tetap diperlukan oleh gaya satu-per-elemen React. | Baik; tes `hardening.test.ts`. |
| Ukuran isi | Batas 3 MB di API (413); `/sync/push` maksimal 100 mutasi. | Ditambah `request_body max_size 4MB` di Caddy untuk rute API. |
| Unggahan QRIS dan foto | Ukuran dibatasi (2 MB), jenis diperiksa dari magic bytes (JPG/PNG saja, bukan dari nama atau Content-Type), nama objek `tenant/UUID acak.ext`, objek yatim dibersihkan saat transaksi gagal. | Baik; tes `settings.test.ts`, `menu.test.ts`. |
| Media | `/media/*` tidak memerlukan token (gambar dimuat `<img>` dan service worker tanpa header), tetapi nama berisi UUID tenant dan UUID acak sehingga tidak dapat ditebak; pola nama ketat menutup penelusuran folder. Tenant lain tidak dapat menemukan atau mendaftar objek. Bocornya satu tautan membuka satu gambar. | Risiko diterima dan dicatat; gambar QRIS statis memang ditunjukkan kepada pelanggan. |
| Isolasi tenant | RLS pada semua tabel tenant; kunci asing komposit. Ditambah tes `isolasi.test.ts`: pemilik dan perangkat tenant B mencoba snapshot, tarik data, laporan, menu, pengaturan, pemulihan, ubah/buka kunci pengguna, hapus menu, putuskan void, dan permintaan void lewat sinkron atas data tenant A; tidak ada kebocoran dan data A tidak berubah. Bukti PIN tenant B ditolak di perangkat tenant A. | Lulus. |
| Pencabutan perangkat | Token dicari dengan hash dan `revoked_at IS NULL`; tenant ditangguhkan juga ditolak. Data lokal di tablet yang dicabut tetap aman dan terkirim lewat perangkat pengganti untuk laci yang sama (id mutasi idempoten). | Lulus; tes `ketahanan2.test.ts`. |
| Token pemilik | Bukti PIN berumur pendek, dicabut saat keluar dan saat PIN diganti, wajib untuk semua rute pemilik; token kasir tidak cukup. | Lulus; tes `hardening.test.ts`, `auth.test.ts`. |
| Sinkron | Kasir yang tidak dikenal atau shift yang bentrok kunci dapat membuat `/sync/push` galat 500 berulang dan menahan antrean sebuah perangkat (gangguan, bukan kebocoran). | Diperbaiki (lihat PROGRESS, tugas B). |

## Ketergantungan

`pnpm audit` dijalankan berkala; temuan saat ini dan alasan tidak diperbarui dicatat di `docs/PROGRESS.md` (irisan 27).
