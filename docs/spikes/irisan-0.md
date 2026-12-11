# Spike irisan 0

Status per butir. Yang butuh perangkat fisik atau akun belum bisa diselesaikan di lingkungan pengembangan ini dan ditandai **menunggu**.

## Performa ketukan ke keranjang

- Metode: `apps/web/spikes/perf.tsx` (hanya dev) menulis ke Dexie dan memperbarui keranjang React pada ketukan yang sama; `e2e/perf.spec.ts` mengukur waktu ketukan sampai gambar berikutnya dengan CPU diperlambat 4x lewat CDP.
- Hasil di mesin pengembangan: 14 produk p95 ≈ 12 ms; 500 produk p95 ≈ 21 ms, maksimum ≈ 41 ms. Target PRD: di bawah 100 ms.
- Keterbatasan: ini proksi (Chrome desktop dengan throttle CPU), bukan HP RAM 3 GB. **Menunggu**: ukur ulang di perangkat nyata.
- Keputusan: **Dexie (IndexedDB) dipertahankan**; tidak ada alasan beralih ke SQLite-WASM.

## Printer Bluetooth thermal 58 mm ESC/POS

- **Menunggu**: butuh printer fisik. Belum ada pengujian.
- Rencana uji: (1) Web Bluetooth ke printer BLE; (2) Web Serial/Bluetooth Classic (SPP) di Chrome Android; (3) bila keduanya gagal pada model umum, cangkang Capacitor dengan plugin SPP. Catat model, hasil pairing, kecepatan, dan stabilitas.
- Encoder ESC/POS dibangun pada irisan 9 di belakang antarmuka `PrinterTransport`, sehingga keputusan transport tidak mengubah encoder.

## Staging dan penyedia hosting

- **Menunggu**: butuh akun penyedia hosting (Singapura, anggaran maksimal Rp500 ribu per bulan). `infra/docker-compose.yml` menyediakan PostgreSQL lokal; uji otomatis memakai PGlite.

## Pembaruan irisan 9: printer

- Encoder ESC/POS (58 mm, 32 kolom) dan transport `WebBluetoothTransport` (BLE) sudah ada di `apps/web/src/printing/`. Uji memakai `FakeTransport`; kegagalan printer hanya mengembalikan `false` dan tidak menyentuh transaksi.
- **Belum terverifikasi pada printer fisik.** Keputusan akhir transport (BLE saja, atau cangkang Android untuk SPP) tetap menunggu uji pada printer thermal 58 mm nyata. Antarmuka `PrinterTransport` membuat penggantian transport tidak mengubah layar.
