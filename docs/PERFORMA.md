# Performa dan ukuran build

## Ukuran (terukur 2026-12-11, `pnpm --filter @laci/web build`)

| Butir | Sebelum pemisahan kode | Sesudah |
| --- | ---: | ---: |
| JS entri (gzip) | 127,3 KB (satu berkas 424 KB) | 117,6 KB (385 KB) |
| JS potongan malas (gzip) | 0 | 14,6 KB (Audit 1,1; Ringkasan 2,3; Menu 3,4; Pengguna 3,6; Owner/HP 4,3) |
| CSS (gzip) | 6,8 KB | 6,8 KB |
| Precache service worker | 887 KiB, 44 entri | 889 KiB, 49 entri |

Sebagian besar ukuran entri adalah pustaka (React, Dexie, zod, dll.), bukan kode aplikasi; font (woff/woff2) membentuk sebagian besar precache.

## Pemisahan kode

Layar khusus pemilik (Ringkasan, Menu, Pengguna, Audit, Owner/HP) dimuat malas dengan `React.lazy` di `apps/web/src/app/App.tsx`. Kasir tidak mengunduh atau mengurai kode itu di jalur Jual. Semua potongan tetap di-precache service worker, jadi tetap terbuka tanpa jaringan: dibuktikan oleh `e2e/offline-lazy.spec.ts` (potongan yang belum pernah dimuat dibuka saat offline, dan aplikasi terbuka dari nol tanpa jaringan). Selama potongan dimuat, area isi tampil kosong sesaat (tanpa teks atau tampilan baru).

## Anggaran

`apps/web/bundle-budget.json` berisi anggaran dengan ruang gerak ±15% dari nilai terukur. `apps/web/scripts/check-budget.mjs` berjalan di akhir `pnpm --filter @laci/web build` (jadi di `pnpm check`) dan hanya gagal bila anggaran terlewati (JS entri gzip ≤ 140 KB, JS malas gzip ≤ 25 KB, CSS gzip ≤ 9 KB, precache ≤ 1.050.000 byte, ≤ 60 entri) atau bila tidak ada lagi potongan malas. Perubahan kecil tidak menggagalkan build; kenaikan besar harus disertai perubahan anggaran yang disadari.

## Performa interaksi

`e2e/perf.spec.ts` mengukur ketukan produk ke keranjang (p95 < 100 ms dengan CPU 4× lebih lambat pada 14 dan 500 produk); hasil terakhir p95 ±22 ms untuk 500 produk. Pengukuran di perangkat nyata (tablet/HP 3 GB RAM) masih menunggu perangkat (`docs/DAFTAR-MENUNGGU.md`).
