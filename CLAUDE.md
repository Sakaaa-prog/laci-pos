# CLAUDE.md

Laci adalah POS SaaS untuk UMKM Indonesia (kedai kopi dulu). Satu orang bekerja bersama Claude Code.

## Dokumen rujukan

- `docs/PRD.md`: kebutuhan produk.
- `docs/ARCHITECTURE.md`: stack, skema, sinkronisasi, struktur folder, irisan 0 sampai 14 dengan kriteria selesai, keputusan terkunci, perbedaan PRD vs desain.
- `docs/design/Main.dc.html` dan `docs/design/Owner.dc.html`: desain UI. Tangkapan layar menyusul di `docs/design/screens/`.

## Aturan desain (mutlak)

- Kedua berkas desain adalah acuan mutlak untuk tampilan dan alur UI. Ikuti tata letak, teks Bahasa Indonesia, warna, ukuran, dan perilaku interaksinya persis.
- Jangan menambah, menghapus, atau mengubah fitur dan layar yang tidak ada di desain.
- Bila PRD dan desain berbeda, desain menang, lalu laporkan perbedaannya kepada pengguna.
- Tambahan di luar desain hanya yang sudah disetujui dan tercatat di `docs/ARCHITECTURE.md` bagian 9.3.
- Kebutuhan berstatus "menunggu desain" tidak dikerjakan dan tidak dibuatkan layar; gunakan pengganti sementara yang tercatat (CLI provisioning).
- Kesesuaian visual belum dapat diverifikasi otomatis sampai tangkapan layar tersedia.

## Cara kerja

- Untuk pekerjaan baru, tulis rencana dulu. Jangan menulis kode aplikasi atau memulai irisan sebelum pengguna menyetujui.
- Urutan irisan dan kriteria selesai mengikuti `docs/ARCHITECTURE.md` bagian 8.
- Tidak ada estimasi minggu; yang mengikat adalah urutan dan kriteria selesai.
- Penjualan yang sudah terjadi tidak pernah ditolak server; transaksi tidak pernah dihapus (void mengubah status).

## Keputusan teknis ringkas

- TypeScript di semua paket; klien PWA React + Vite + Tailwind; server Hono + Drizzle + PostgreSQL dengan RLS per tenant; data lokal Dexie.
- Offline-first: tulis lokal dan outbox dalam satu transaksi, push idempoten, ID dibuat di klien.
- Metode bayar: tunai, QRIS, debit, transfer. Tanpa utang, pelanggan, dan stok.
- Satu laci terikat ke satu perangkat. Edit master data hanya online.
- Kasir hanya tablet (lebar minimal 768 px); iOS tidak didukung untuk kasir offline.
- Penyedia pembayaran lewat antarmuka `PaymentProvider`, mock dulu.

## Bahasa

Semua teks antarmuka, dokumen, dan pesan commit memakai Bahasa Indonesia.

## Git

- Jangan pernah menambahkan trailer `Co-Authored-By: Claude ...` di pesan commit, dan jangan menambahkan "Generated with Claude Code" atau atribusi Claude lain di deskripsi PR. Commit hanya atas nama identitas git pengguna.
- Commit dan push hanya bila diminta. Dalam mode autopilot yang diperintahkan pengguna, satu commit dan push per irisan ke `origin/main`.

## Perintah build dan uji

Prasyarat: Node 22, pnpm (`corepack enable`). Basis data lokal opsional: `docker compose -f infra/docker-compose.yml up -d` lalu `DATABASE_URL=postgres://laci:laci@localhost:5432/laci pnpm --filter @laci/api migrate`.

- `pnpm install`
- `pnpm check`: lint, typecheck, tes unit, dan build sekaligus (jalankan sebelum commit).
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` secara terpisah.
- `pnpm e2e`: Playwright memakai Chrome terpasang; membangun dan menyajikan PWA, mengukur performa, menguji offline.
- `pnpm dev:web` (Vite) dan `pnpm dev:api` (butuh `DATABASE_URL`).
- Uji API memakai PGlite (Postgres WASM) sehingga tidak butuh Docker.
