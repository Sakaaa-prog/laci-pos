# Kesiapan pilot (irisan 14)

Status per butir kriteria selesai di `ARCHITECTURE.md` bagian 8. "Terverifikasi" berarti sudah dijalankan di sini; sisanya butuh akun atau perangkat.

| Butir | Status | Bukti / yang dibutuhkan |
| --- | --- | --- |
| Pembatasan laju | Terverifikasi | `apps/api/src/lib/rateLimit.ts`: aktivasi 20/menit per alamat (cegah tebak token), 1.200/menit per perangkat, QRIS 60/menit. Jawaban 429 + `Retry-After` dikirim sebelum mutasi diproses, jadi penjualan tidak hilang; klien mengulang dengan backoff. Uji: `ops.test.ts`. Di balik proxy, alamat dibaca dari `X-Forwarded-For` (proxy harus menimpanya). Pembatas di memori satu proses; pindah ke penyimpanan bersama bila API dijalankan lebih dari satu salinan. |
| Pemantauan sinkron | Terverifikasi (lokal) | `GET /ops/metrics` (aktif hanya bila `OPS_TOKEN` diatur, `Authorization: Bearer`): hitungan applied/duplicate/rejected, alasan penolakan, galat, 429. Log JSON `sync.push.rejected` dan `sync.push.error` per kumpulan. Menunggu: pemasangan pengumpul/pemberi peringatan di hosting (mis. peringatan bila rejected > 0,5% dari applied). |
| Uji beban 5.000 transaksi/hari | Terverifikasi di PGlite | `pnpm --filter @laci/api load`: 5.000 penjualan (2 item, campuran tunai/QRIS) dalam kumpulan 50 masuk tepat sekali; hasil terakhir 211 trx/dtk, p95 kumpulan 245 ms, laporan pemilik 60 ms. Kebutuhan nyata ≈ 0,06 trx/dtk rata-rata. PGlite pesimistis; ulangi di staging dengan PostgreSQL sungguhan. |
| Kegagalan sinkron < 0,5% pada uji kekacauan | Terverifikasi | `chaos.test.ts`: tepat N transaksi pada 3 benih (kegagalan permanen 0%; kegagalan sementara selalu pulih lewat pengiriman ulang idempoten). |
| Cadangan dan uji pemulihan | **Skrip siap, belum dijalankan** | `infra/backup.sh` dan `infra/restore-check.sh` (pg_dump → pemulihan ke basis data sementara → banding jumlah baris). Mesin ini tidak punya Docker/`pg_dump`/`psql`; sintaks sudah diperiksa saja. Butuh: PostgreSQL nyata di staging. Jadwal cadangan harian + salinan di luar server mengikuti penyedia hosting. |
| Staging di Asia Tenggara | **Menunggu akun** | Butuh akun hosting (Singapura, ≤ Rp500 ribu/bulan). Termasuk meneruskan `/reports` ke API di proksi produksi dan `OPS_TOKEN`. |
| Notifikasi push pemilik | Dilewati (opsional) | Sesuai keputusan: tanpa push, status "Void menunggu persetujuan" di Riwayat dan kartu "Perlu tindak lanjut" di Owner tetap berfungsi. |
| Printer fisik, HP RAM 3 GB | **Menunggu perangkat** | Lihat `docs/spikes/irisan-0.md`. |
