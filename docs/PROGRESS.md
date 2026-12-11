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
