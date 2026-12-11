# Kemajuan pengerjaan

Rencana ringkas: kerjakan irisan 0 sampai 14 dari `ARCHITECTURE.md` bagian 8 secara berurutan. Tiap irisan: implementasi sesuai desain, tes + lint + typecheck lulus, commit dan push, catatan 3 baris di bawah.

Berhenti dan lapor bila: irisan berikutnya "menunggu desain"; keputusan tak bisa dibatalkan dan dua arah; tes tak lulus setelah beberapa upaya; butuh kunci rahasia atau akun yang belum ada.

## Log irisan

### Irisan 0: Fondasi dan spike (selesai sebagian)
- Selesai: monorepo pnpm, CI GitHub Actions, PWA terpasang dan terbuka offline (uji e2e), token desain + font dihosting sendiri, API Hono dengan migrator SQL dan uji PGlite, spike performa (p95 21 ms pada 500 produk, CPU 4x lebih lambat), perintah di CLAUDE.md.
- Keputusan kecil: migrasi SQL tulisan tangan (bukan drizzle-kit) agar RLS dan trigger terkendali; uji API memakai PGlite tanpa Docker; Dexie dipertahankan; ikon PWA polos huruf L (sementara, bukan bagian desain).
- Menunggu (butuh perangkat/akun, tercatat di `docs/spikes/irisan-0.md`): spike printer fisik, pengukuran di HP RAM 3 GB, staging di hosting Singapura. Irisan 9 akan membangun encoder ESC/POS di belakang `PrinterTransport` dengan transport diuji memakai tiruan.
