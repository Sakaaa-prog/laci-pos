# Daftar menunggu keputusan atau sumber daya pemilik

Diurutkan menurut prioritas. **P0** menghalangi pilot di kedai nyata, **P1** perlu sebelum dibuka ke publik atau pelanggan kedua, **P2** dapat menyusul. Status per 2026-12-11. Rujukan: `docs/PROGRESS.md`, `docs/ARCHITECTURE.md` bagian 8 dan 9.3.

## P0: sebelum pilot

| # | Butir | Yang dibutuhkan dari Anda | Mengapa menunggu | Rujukan |
| --- | --- | --- | --- | --- |
| 1 | Hasil uji malam | Jalankan `docs/UJI-MALAM.md` (kolom Lulus/Gagal) dan kirim temuan | Hanya Anda yang memegang tablet dan HP; tes otomatis tidak menggantikan | `docs/UJI-MALAM.md` |
| 2 | Printer thermal fisik (58 mm, BLE) | Satu printer Bluetooth BLE untuk uji; bila printer Bluetooth Classic (SPP) perlu cangkang Android | Cetak sungguhan belum pernah dicoba; tes hanya memeriksa byte dan tata letak | `docs/UJI-MANUAL.md` ("Uji printer fisik"), `docs/spikes` |
| 3 | Tablet dan HP nyata, termasuk HP RAM 3 GB | Satu tablet kasir (≥ 768 px) dan satu HP Android murah | Performa (ketukan < 100 ms), PWA terpasang, offline, dan baterai hanya bisa dibuktikan di perangkat nyata; angka sekarang dari laptop dengan CPU diperlambat | `docs/PERFORMA.md`, `docs/PILOT.md` |
| 4 | Staging dengan Docker | Satu server/VPS (atau laptop dengan Docker) dan domain | Dockerfile, compose, Caddy, HTTPS, dan healthcheck belum pernah dibangun/dijalankan; laptop pengembangan tidak punya Docker/Caddy | `docs/DEPLOY.md`, irisan 25 |
| 5 | PostgreSQL asli | Instance PostgreSQL (staging cukup) | Semua tes memakai PGlite (Postgres WASM); belum ada uji pada PostgreSQL nyata: kunci penasihat migrasi, kolam sambungan, `pg_dump`/`pg_restore`, RLS dengan peran nyata | irisan 25, tugas 3 dan 9 |
| 6 | Uji cadangan dan pemulihan nyata | Setelah butir 5: jalankan `infra/backup.sh` lalu `infra/restore-check.sh` | Dilewati karena tidak ada `psql`/`pg_dump` | `docs/DEPLOY.md` bagian 5, `docs/RUNBOOK.md` bagian 5 |
| 7 | Bucket R2/S3 asli | Akun dan bucket pribadi (R2 atau S3) dengan kunci baca/tulis/hapus | Penyimpanan S3 baru diuji dengan tiruan; tanda tangan SigV4 cocok vektor resmi AWS tetapi belum pernah bicara dengan layanan nyata | irisan 26 |
| 8 | Push dari server nyata | Domain HTTPS (push butuh konteks aman di luar localhost) dan kunci VAPID produksi | Baru diuji lewat `localhost` dan kabel USB | irisan 23, `docs/RUNBOOK.md` |

## P1: sebelum publik atau pelanggan kedua

| # | Butir | Yang dibutuhkan dari Anda | Rujukan |
| --- | --- | --- | --- |
| 9 | Lisensi repositori | Pilih lisensi (atau tetap tertutup). README mencatat "semua hak dicadangkan" sampai diputuskan | `README.md` |
| 10 | Email penulis commit lama | Email noreply sudah dipakai untuk commit baru. Riwayat lama (±45 commit) masih memuat alamat Gmail pribadi sebagai penulis. Putuskan: biarkan (repo privat) atau tulis ulang riwayat (butuh force push dan persetujuan eksplisit) sebelum repo dibuat publik | `docs/PROGRESS.md` (audit publik) |
| 11 | Peran Manajer | Putuskan apakah peran Manajer dibangun; sekarang hanya ada di enum skema dan baris usulan "Manajer" dengan jadwal "-" di layar Pengguna tanpa UI untuk menambahnya | ARCHITECTURE 9.3 (#5) |
| 12 | Persetujuan teks UI di luar desain | Tinjau tabel "Ringkasan: teks menunggu persetujuan pemilik" (termasuk Pengaturan, pemulihan PIN, dan CLI penyedia) | ARCHITECTURE 9.3 |
| 13 | Perbedaan desain-vs-aplikasi | Selesai: toast jaringan dibangun (T5), lebar kertas ada di Pengaturan (T1), baris void merah dan nama pelanggan tidak ada di desain terbaru dan tidak dibangun (T6). Tidak ada tindakan | `docs/DESIGN-PARITY.md` |
| 14 | Pendaftaran, tagihan, paket | Ditiadakan (dijual sekali jadi). Pelanggan baru dibuat penjual lewat `pnpm admin`; pemulihan PIN pemilik lewat kode pemulihan atau `owner:reset-pin`. Tidak ada tindakan | `docs/RUNBOOK.md` |
| 15 | Privasi data: ekspor dan hapus data akun | Desain dan kebijakan; sekarang prosedur manual | ARCHITECTURE bagian 8 |
| 16 | Pemantauan dan cadangan terjadwal | Layanan uptime untuk `/health/ready`, jadwal cron `infra/backup.sh`, tujuan salinan di luar server | `docs/RUNBOOK.md` |
| 17 | CI GitHub | Pastikan Actions aktif dan `pnpm check` hijau di GitHub (belum pernah terlihat berjalan dari sini) | `.github/workflows/ci.yml` |

## P2: dapat menyusul

| # | Butir | Catatan |
| --- | --- | --- |
| 18 | Filter tanggal Riwayat dan Audit | Menunggu desain; sekarang hanya hari ini |
| 19 | Impor CSV/Excel dan kelola kategori | Menunggu desain; CLI/seed sementara |
| 20 | Fase 3: multi-gerai (pembuatan), pecah bayar, refund parsial | Belum ada; skema multi-gerai sudah ada |
| 21 | Dependensi dengan temuan `pnpm audit` (4 moderate: `glob`/`minimatch` di bawah `vite-plugin-pwa > workbox-build`, alat build saja) | Dipantau; hilang saat workbox-build memakai glob ≥ 14 |
| 22 | Ukuran JS entri (gzip 133 KB dari anggaran 140 KB) | Zod 4 menambah ±14 KB; bila perlu `zod/mini` |
| 23 | Selisih jam: offset jam server hanya di memori | Setelah muat ulang offline, kunci PIN kasir memakai jam perangkat sampai snapshot pertama |
| 24 | Pembaca layar nyata, perangkap fokus dialog, `aria-live` galat formulir | `docs/AKSESIBILITAS.md` bagian "Belum dicakup" |
| 25 | Peta layar lebar 80 mm di UI dan uji printer 80 mm | Kode siap (`cols`), belum ada pengaturan |
| 26 | Versi mayor lain yang tertinggal | React 19, ESLint 10, Vite 7/8 (menunggu `vite-plugin-pwa` baru), Hono 5, pglite 0.6: kerjakan satu per satu bila perlu |

## Ditambahkan sesi otonom 3

| # | Butir | Yang dibutuhkan dari Anda | Rujukan |
| --- | --- | --- | --- |
| 18 | Teks di luar desain pada Pengaturan, pemulihan PIN, dan audit baru | Setujui atau ubah teks (ARCHITECTURE 9.3) | ARCHITECTURE 9.3 |
| 19 | Harga jual sekali jadi dan dukungan purnajual | Putuskan; di luar produk | PRD "Model penjualan" |
| 20 | Prosedur verifikasi identitas pemilik yang lupa PIN dan kode | Tinjau langkah yang disarankan di RUNBOOK 2a | `docs/RUNBOOK.md` |
| 21 | Layar pembuatan PIN saat aktivasi | Tidak ada di desain; sementara PIN awal dan kode pemulihan pertama dicetak CLI | `docs/PROGRESS.md` |
| 22 | Uji di tablet dan HP nyata: bayar QRIS statis (cetak QR ke layar), transfer, pemulihan PIN | Jalankan skenario baru di UJI-MANUAL dan UJI-MALAM | `docs/UJI-MANUAL.md` |
