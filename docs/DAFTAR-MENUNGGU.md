# Daftar menunggu keputusan atau sumber daya pemilik

Diurutkan menurut prioritas. **P0** menghalangi pilot di kedai nyata, **P1** perlu sebelum dibuka ke publik atau pelanggan kedua, **P2** dapat menyusul. Status per 2026-12-15 (nomor unik dan tidak dipakai ulang). Rujukan: `docs/PROGRESS.md`, `docs/ARCHITECTURE.md` bagian 8 dan 9.3.

Status keputusan: **Selesai** (tidak perlu tindakan), **Ditunda** (sudah diputuskan menunda; tidak menghalangi), **Menunggu** (butuh keputusan atau sumber daya Anda).

## P0: sebelum pilot

| # | Butir | Yang dibutuhkan dari Anda | Mengapa menunggu | Status | Rujukan |
| --- | --- | --- | --- | --- | --- |
| 1 | Hasil uji malam | Jalankan `docs/UJI-MALAM.md` (kolom Lulus/Gagal) dan kirim temuan | Hanya Anda yang memegang tablet dan HP; tes otomatis tidak menggantikan | Menunggu | `docs/UJI-MALAM.md` |
| 2 | Printer thermal fisik (58 mm, BLE) | Satu printer Bluetooth BLE untuk uji; bila printer Bluetooth Classic (SPP) perlu cangkang Android | Cetak sungguhan belum pernah dicoba; tes hanya memeriksa byte dan tata letak | Menunggu | `docs/UJI-MANUAL.md` ("Uji printer fisik"), `docs/spikes` |
| 3 | Tablet dan HP nyata, termasuk HP RAM 3 GB | Satu tablet kasir (≥ 768 px) dan satu HP Android murah; termasuk uji perangkat pemilik landscape, QRIS statis, transfer, dan pemulihan PIN | Performa (ketukan < 100 ms), PWA terpasang, offline, dan baterai hanya bisa dibuktikan di perangkat nyata | Menunggu | `docs/PERFORMA.md`, `docs/PILOT.md`, `docs/UJI-MANUAL.md` |
| 4 | Staging dengan Docker | Satu server/VPS (atau laptop dengan Docker) dan domain | Dockerfile, compose, Caddy, HTTPS, dan healthcheck belum pernah dibangun/dijalankan | Menunggu | `docs/DEPLOY.md`, irisan 25 |
| 5 | PostgreSQL asli | Instance PostgreSQL (staging cukup) | Semua tes memakai PGlite; belum ada uji pada PostgreSQL nyata: migrasi 0001 sampai 0014, kunci penasihat, kolam sambungan, RLS dengan peran nyata (cadangkan basis data sebelum migrasi 0014) | Menunggu | irisan 25 |
| 6 | Uji cadangan dan pemulihan nyata | Setelah butir 5: jalankan `infra/backup.sh` lalu `infra/restore-check.sh` | Dilewati karena tidak ada `psql`/`pg_dump` | Menunggu | `docs/DEPLOY.md` bagian 5, `docs/RUNBOOK.md` bagian 5 |
| 7 | Bucket R2/S3 asli | Akun dan bucket pribadi (R2 atau S3) dengan kunci baca/tulis/hapus | Penyimpanan S3 baru diuji dengan tiruan; SigV4 cocok vektor resmi AWS tetapi belum pernah bicara dengan layanan nyata | Menunggu | irisan 26 |
| 8 | Push dari server nyata | Domain HTTPS dan kunci VAPID produksi | Baru diuji lewat `localhost` dan kabel USB | Menunggu | irisan 23, `docs/RUNBOOK.md` |
| 9 | Kunci layar HP pemilik | Pasang kunci layar di HP pemilik | Perangkat pemilik menyimpan salinan transaksi 30 hari | Menunggu | `docs/PROGRESS.md` (Beranda landscape) |

## P1: sebelum publik atau pelanggan kedua

| # | Butir | Keputusan atau tindakan | Status | Rujukan |
| --- | --- | --- | --- | --- |
| 10 | Lisensi repositori | Diputuskan: repositori tetap tertutup ("semua hak dicadangkan") | Selesai | `README.md` |
| 11 | Email penulis commit lama | Riwayat lama (±45 commit) memuat Gmail pribadi. Diputuskan: ditunda. Tinjau ulang sebelum repo dibuat publik (tulis ulang riwayat butuh force push dan persetujuan eksplisit) | Ditunda | `docs/PROGRESS.md` (audit publik) |
| 12 | Peran Manajer | Diputuskan: ditunda. Sekarang hanya ada di enum skema dan baris usulan "Manajer" dengan jadwal "-" di layar Pengguna, tanpa UI untuk menambahnya | Ditunda | ARCHITECTURE 9.3 (#5) |
| 13 | Persetujuan teks UI di luar desain | Disetujui: tabel 9.3 butir 1 sampai 4 dan 6 (Pengguna, audit, aksesibilitas) beserta teks Pengaturan, pemulihan PIN, audit baru, dan hapus menu. Butir 9.3 #13 (audit "perlu ditinjau" untuk penjualan yatim, ditambahkan 2026-12-15) belum ditinjau | Selesai, kecuali 9.3 #13 (Menunggu) | ARCHITECTURE 9.3 |
| 14 | Penanda "perlu ditinjau" di Riwayat/Beranda | Desain belum punya tempat. Sekarang hanya tampil sebagai baris audit; putuskan apakah desain perlu penanda | Menunggu desain | ARCHITECTURE 9.3 (#13) |
| 15 | Harga jual sekali jadi dan dukungan purnajual | Diputuskan: dibahas setelah pilot | Ditunda | PRD "Model penjualan" |
| 16 | Prosedur verifikasi identitas pemilik yang lupa PIN dan kode | Disetujui 2026-12-15 (RUNBOOK 2a), dengan aturan tambahan: PIN pemilik tidak pernah diatur ulang hanya berdasarkan chat atau pesan teks; verifikasi minimal nama pemilik, nomor HP terdaftar, dan bukti identitas atau kedai (foto KTP atau foto kedai), lebih baik lewat panggilan video atau telepon ke nomor terdaftar; setiap pengaturan ulang penyedia tercatat di audit lewat CLI | Selesai | `docs/RUNBOOK.md` |
| 17 | Layar pembuatan PIN saat aktivasi | Diputuskan: ditunda. Tidak ada di desain; sementara PIN awal dan kode pemulihan pertama dicetak CLI | Ditunda | `docs/PROGRESS.md` |
| 18 | Privasi data: ekspor dan hapus data akun | Diputuskan: prosedur manual cukup | Selesai | ARCHITECTURE bagian 8 |
| 19 | Pemantauan dan cadangan terjadwal | Layanan uptime untuk `/health/ready`, jadwal cron `infra/backup.sh`, tujuan salinan di luar server | Menunggu | `docs/RUNBOOK.md` |
| 20 | CI GitHub | Pastikan Actions aktif dan `pnpm check` hijau di GitHub (belum pernah terlihat berjalan dari sini) | Menunggu | `.github/workflows/ci.yml` |
| 21 | Pendaftaran, tagihan, paket | Ditiadakan (dijual sekali jadi). Pelanggan baru dibuat penjual lewat `pnpm admin` | Selesai | `docs/RUNBOOK.md` |

## P2: dapat menyusul

| # | Butir | Catatan | Status |
| --- | --- | --- | --- |
| 22 | Filter tanggal Riwayat dan Audit | Menunggu desain; sekarang hanya hari ini | Menunggu desain |
| 23 | Impor CSV/Excel dan kelola kategori | Menunggu desain; CLI/seed sementara | Menunggu desain |
| 24 | Fase 3: multi-gerai (pembuatan), pecah bayar, refund parsial | Belum ada; skema multi-gerai sudah ada | Ditunda |
| 25 | Selisih jam: offset jam server hanya di memori | Setelah muat ulang offline, kunci PIN kasir memakai jam perangkat sampai snapshot pertama | Ditunda |
| 26 | Pembaca layar nyata, perangkap fokus dialog, `aria-live` galat formulir | `docs/AKSESIBILITAS.md` bagian "Belum dicakup" | Ditunda |
| 27 | Pengaturan lebar kertas 80 mm sudah ada; uji printer 80 mm belum | Bergantung butir 2 | Ditunda |
| 28 | Kas masuk/keluar (`cash.movement`) untuk shift hilang tetap ditolak (`shift_not_found`) | Berbeda dari penjualan; masuk "perlu tindakan" di tablet | Ditunda |
| 29 | Kunci pemulihan PIN 15 menit dapat dipicu pemegang perangkat kasir dengan menebak kode salah 5 kali | Gangguan, bukan pembobolan; pemilik tetap masuk dengan PIN. Risiko diterima | Selesai (diterima) |

Dihapus dari daftar karena sudah selesai atau usang: `pnpm audit` (bersih lewat `overrides` pada `pnpm-workspace.yaml`), anggaran ukuran JS (diawasi otomatis oleh `pnpm build`), dan versi mayor yang tertinggal (React 19, ESLint 10, Vite 7/8, Hono 5, pglite 0.6; dikerjakan satu per satu bila perlu, bukan keputusan Anda).
