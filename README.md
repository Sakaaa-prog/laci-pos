# Laci

POS SaaS untuk UMKM Indonesia, kedai kopi lebih dulu. Kasir memakai tablet (PWA offline-first), pemilik memantau lewat HP dan layar kelola di tablet. Semua teks antarmuka dalam Bahasa Indonesia.

Status: pra-pilot. Irisan 0 sampai 29 dikerjakan (lihat `docs/PROGRESS.md`); staging, Docker, PostgreSQL nyata, printer, dan perangkat nyata belum diuji (lihat `docs/DAFTAR-MENUNGGU.md`).

## Fitur utama

- Penjualan tunai, QRIS, debit, dan transfer; shift dan kas laci; struk; riwayat; void dengan persetujuan pemilik.
- Offline-first: data ditulis lokal (Dexie) bersama antrean kirim dalam satu transaksi, lalu disinkronkan idempoten. Penjualan yang sudah terjadi tidak pernah ditolak server dan transaksi tidak pernah dihapus (void mengubah status).
- Pemilik: ringkasan, kelola menu, kelola pengguna, log audit hanya-tambah, notifikasi push untuk void baru.
- Multi-tenant dengan RLS PostgreSQL per tenant; PIN di-hash argon2id di server.

Desain UI mutlak ada di `docs/design/Main.dc.html` dan `Owner.dc.html`. Kebutuhan produk di `docs/PRD.md`, arsitektur dan keputusan terkunci di `docs/ARCHITECTURE.md`.

## Menjalankan di laptop

Prasyarat: Node 22 dan pnpm (`corepack enable`).

```
pnpm install
pnpm dev:api:mem     # API dengan basis data di memori dan data contoh "Kedai Pelita" (http://localhost:8787)
pnpm dev:web         # PWA (http://localhost:5173), meneruskan rute API ke 8787
```

Dengan PostgreSQL nyata: `docker compose -f infra/docker-compose.yml up -d`, lalu
`DATABASE_URL=postgres://laci:laci@localhost:5432/laci pnpm --filter @laci/api migrate` dan `pnpm dev:api`.

Data contoh (hanya pengembangan): kasir Dimas (PIN 1111), Rina (2222), pemilik Hendra (9999). Jangan pernah dipakai di produksi.

## Pengujian

- `pnpm check`: lint, typecheck, tes unit, dan build termasuk anggaran ukuran (dijalankan CI).
- `E2E_API_PORT=8801 E2E_WEB_PORT=4801 E2E_DEV_PORT=5801 pnpm e2e --workers=1`: Playwright dengan Chrome terpasang.
- `pnpm design:parity`: laporan kesesuaian teks dengan desain (`docs/DESIGN-PARITY.md`; tidak bagian dari `pnpm check`).
- Tes manual di perangkat: `docs/UJI-MANUAL.md`; daftar periksa uji malam: `docs/UJI-MALAM.md`.
- Aksesibilitas (axe-core di e2e): `docs/AKSESIBILITAS.md`. Performa dan anggaran ukuran: `docs/PERFORMA.md`.

## Struktur

```
apps/api        Hono + PostgreSQL (RLS), modul sinkron, auth PIN, push, penyimpanan foto
apps/web        PWA React + Vite + Tailwind + Dexie
apps/landing    halaman pemasaran statis (Vite + React), diterapkan terpisah di Vercel
packages/shared skema zod, aturan bersama (uang, audit, PIN, pengguna)
packages/config konfigurasi bersama
e2e             uji Playwright
infra           Dockerfile, Caddy, docker-compose, skrip cadangan dan pemulihan
scripts         skrip bantu (ikon, kesesuaian teks desain)
docs            PRD, arsitektur, desain, progres, penerapan, runbook, uji manual dan uji malam, aksesibilitas, performa, daftar menunggu
```

## Penerapan

Lihat `docs/DEPLOY.md` (Docker, Caddy, HTTPS, migrasi, cadangan, rollback) dan `.env.example`. Operasional harian dan insiden: `docs/RUNBOOK.md` (kesehatan `/health/live` dan `/health/ready`, log, membuka kunci, memutar rahasia).

## Keamanan

Lihat `SECURITY.md`.

## Lisensi

Belum dipilih (menunggu keputusan pemilik). Sampai lisensi ditetapkan, semua hak dicadangkan dan berkas ini tidak memberi izin pakai ulang.

## Halaman pemasaran (Vercel)

`apps/landing` adalah situs statis terpisah dari PWA. Di Vercel: impor repositori, atur **Root Directory** ke `apps/landing` (biarkan berkas di luar Root Directory ikut disertakan), pilih Node.js 22.x, lalu deploy. Perintah pasang, build, keluaran, rute, dan header cache sudah ada di `apps/landing/vercel.json`. Lokal: `pnpm --filter @laci/landing dev` (port 5174). Rincian di `docs/ARCHITECTURE.md` bagian 7.
