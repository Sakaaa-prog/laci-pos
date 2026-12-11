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

## Ketergantungan

`pnpm audit` dijalankan berkala; temuan saat ini dan alasan tidak diperbarui dicatat di `docs/PROGRESS.md` (irisan 27).
