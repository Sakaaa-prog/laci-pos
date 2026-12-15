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

## Uji beban 3 perangkat (2026-12-15)

`pnpm test:beban` (`apps/api/src/beban.test.ts`, di luar `pnpm check`): 5.000 penjualan (1 item, kelipatan 1 sampai 3, campuran tunai/QRIS/debit/transfer) dari 3 perangkat simulasi dengan laci masing-masing, dikirim bergantian dalam kumpulan 50 lewat `/sync/push` di PGlite (WASM; pesimistis dibanding PostgreSQL sungguhan). Lalu seluruhnya dikirim ulang, shift ditutup, laporan pemilik dan tarik data diukur. Hasil juga ditulis ke `.data/beban.json`.

Yang diperiksa dan lulus: tepat 5.000 transaksi (id unik, satu item dan satu pembayaran per transaksi, tanpa nomor struk ganda, tanpa bendera), kirim ulang seluruhnya dijawab `duplicate` semua, total omzet di basis data sama dengan hitungan lokal, `expected_cash` tiap shift = modal + total tunai dengan selisih 0, laporan pemilik hari ini (jumlah transaksi dan omzet) sama dengan hitungan lokal, tarik data halaman demi halaman mendapat 5.000 id unik.

| Ukuran | Sebelum indeks | Sesudah migrasi 0015 |
| --- | ---: | ---: |
| Kirim 5.000 transaksi (3 perangkat) | 38,6 dtk (130 trx/dtk) | 21,8 dtk (229 trx/dtk) |
| p95 satu kumpulan 50 mutasi | 234 ms | 225 ms |
| Kirim ulang semuanya (semua duplikat) | 8,2 dtk | 8,1 dtk |
| Laporan pemilik | 71 ms | 73 ms |
| Tarik data penuh (6 halaman x 1.000) | 17,3 dtk | 0,4 dtk |

Temuan: kueri tarik data dan tutup shift memindai tabel penuh pada `payments(transaction_id)`, `transaction_item_modifiers(item_id)`, `transactions(shift_id)`, `cash_movements(shift_id)`, dan `audit_log(device_id)`. Migrasi baru `0015_indeks_beban.sql` menambah kelima indeks (migrasi lama tidak diubah). Kebutuhan nyata kedai kopi sekitar 0,06 trx/dtk rata-rata, jauh di bawah kapasitas. Ulangi di staging dengan PostgreSQL sungguhan sebelum pilot. Uji beban satu perangkat lama tetap ada: `pnpm --filter @laci/api load`.
