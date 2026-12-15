# Daftar menunggu keputusan atau sumber daya pemilik

Diurutkan menurut prioritas. **P0** menghalangi pilot di kedai nyata, **P1** perlu sebelum dibuka ke publik atau pelanggan kedua, **P2** dapat menyusul. Status per 2026-12-15, setelah sesi otonom 4 (nomor unik dan tidak dipakai ulang). Rujukan: `docs/PROGRESS.md`, `docs/ARCHITECTURE.md` bagian 8 dan 9.3.

Status keputusan: **Selesai** (tidak perlu tindakan), **Ditunda** (sudah diputuskan menunda; tidak menghalangi), **Menunggu** (butuh keputusan atau pekerjaan Anda), **Butuh perangkat** (hanya bisa dibuktikan di perangkat, server, atau akun nyata), **Menunggu desain**.

## P0: sebelum pilot

| # | Butir | Yang dibutuhkan dari Anda | Mengapa menunggu | Status | Rujukan |
| --- | --- | --- | --- | --- | --- |
| 1 | Hasil uji malam | Jalankan `docs/UJI-MALAM.md` (bagian 1 sampai 21, kotak centang dan kolom Temuan) dan kirim temuan | Hanya Anda yang memegang tablet dan HP; tes otomatis tidak menggantikan | Menunggu | `docs/UJI-MALAM.md` |
| 2 | Printer thermal fisik (58 mm, BLE) dan printer Bluetooth Classic | Satu printer BLE untuk jalur Bluetooth langsung, dan satu printer Bluetooth Classic (SPP) yang dipasangkan di tablet untuk jalur cadangan dialog cetak peramban (baru, belum dicoba di printer nyata) | Cetak sungguhan belum pernah dicoba; tes hanya memeriksa byte, tata letak, dan CSS cetak | Butuh perangkat | `docs/UJI-MANUAL.md` ("Uji printer fisik"), `docs/UJI-MALAM.md` bagian 19, `docs/spikes` |
| 3 | Tablet dan HP nyata, termasuk HP RAM 3 GB | Satu tablet kasir (≥ 768 px) dan satu HP Android murah; termasuk uji perangkat pemilik landscape, QRIS statis, transfer, pemulihan PIN, dan penyimpanan penuh | Performa (ketukan < 100 ms), PWA terpasang, offline, dan baterai hanya bisa dibuktikan di perangkat nyata | Butuh perangkat | `docs/PERFORMA.md`, `docs/PILOT.md`, `docs/UJI-MANUAL.md` |
| 4 | Staging dengan Docker | Satu VPS (atau laptop dengan Docker) dan domain; ikuti `docs/STAGING-CHECKLIST.md` (image API diubah di sesi 4 dan belum pernah dibangun) | Dockerfile, compose, Caddy, HTTPS, dan healthcheck belum pernah dibangun/dijalankan | Butuh perangkat | `docs/STAGING-CHECKLIST.md`, `docs/DEPLOY.md`, irisan 25 |
| 5 | PostgreSQL asli | Instance PostgreSQL (staging cukup) | Semua tes memakai PGlite; belum ada uji pada PostgreSQL nyata: migrasi 0001 sampai 0016 (0014 menghapus kolom paket; 0015 menambah indeks; 0016 tabel audit penyedia; cadangkan sebelum migrasi), kunci penasihat, kolam sambungan, RLS dengan peran nyata, dan ulangi `pnpm test:beban` dengan angka nyata | Butuh perangkat | irisan 25, `docs/PERFORMA.md` |
| 6 | Uji cadangan dan pemulihan nyata | Setelah butir 5: bagian 8 dan 9 `docs/STAGING-CHECKLIST.md` (cron cadangan, uji pulihkan) | Dilewati karena tidak ada `psql`/`pg_dump` | Butuh perangkat | `docs/DEPLOY.md` bagian 5, `docs/RUNBOOK.md` bagian 5 |
| 7 | Bucket R2/S3 asli | Akun dan bucket pribadi (R2 atau S3) dengan kunci baca/tulis/hapus | Penyimpanan S3 baru diuji dengan tiruan; SigV4 cocok vektor resmi AWS tetapi belum pernah bicara dengan layanan nyata | Butuh perangkat | irisan 26 |
| 8 | Push dari server nyata | Domain HTTPS dan kunci VAPID produksi | Baru diuji lewat `localhost` dan kabel USB | Butuh perangkat | irisan 23, `docs/RUNBOOK.md` |
| 9 | Kunci layar HP pemilik | Pasang kunci layar di HP pemilik | Perangkat pemilik menyimpan salinan transaksi 30 hari | Menunggu | `docs/PROGRESS.md` (Beranda landscape) |

## P1: sebelum publik atau pelanggan kedua

| # | Butir | Keputusan atau tindakan | Status | Rujukan |
| --- | --- | --- | --- | --- |
| 10 | Lisensi repositori | Diputuskan: repositori tetap tertutup ("semua hak dicadangkan") | Selesai | `README.md` |
| 11 | Email penulis commit lama | Riwayat lama (44 commit per 2026-12-15) memuat Gmail pribadi. Diputuskan: ditunda. Tinjau ulang sebelum repo dibuat publik (tulis ulang riwayat butuh force push dan persetujuan eksplisit) | Ditunda | `docs/PROGRESS.md` (audit publik) |
| 12 | Peran Manajer | Diputuskan: ditunda. Sekarang hanya ada di enum skema dan baris usulan "Manajer" dengan jadwal "-" di layar Pengguna, tanpa UI untuk menambahnya | Ditunda | ARCHITECTURE 9.3 (#5) |
| 13 | Persetujuan teks UI di luar desain | Disetujui: tabel 9.3 butir 1 sampai 4 dan 6 (Pengguna, audit, aksesibilitas) beserta teks Pengaturan, pemulihan PIN, audit baru, dan hapus menu. Belum ditinjau: 9.3 #13 (audit "perlu ditinjau"), #14 (cetak lewat peramban sebagai cadangan; tanpa teks baru), #15 (toast penyimpanan penuh) | Selesai, kecuali 9.3 #13, #14, #15 (Menunggu) | ARCHITECTURE 9.3 |
| 14 | Penanda "perlu ditinjau" di Riwayat/Beranda | Desain belum punya tempat. Sekarang hanya tampil sebagai baris audit; putuskan apakah desain perlu penanda | Menunggu desain | ARCHITECTURE 9.3 (#13) |
| 15 | Harga jual sekali jadi dan dukungan purnajual | Diputuskan: dibahas setelah pilot | Ditunda | PRD "Model penjualan" |
| 16 | Prosedur verifikasi identitas pemilik yang lupa PIN dan kode | Disetujui 2026-12-15 (RUNBOOK 2a), dengan aturan tambahan: PIN pemilik tidak pernah diatur ulang hanya berdasarkan chat atau pesan teks; verifikasi minimal nama pemilik, nomor HP terdaftar, dan bukti identitas atau kedai (foto KTP atau foto kedai), lebih baik lewat panggilan video atau telepon ke nomor terdaftar; setiap pengaturan ulang penyedia tercatat di audit lewat CLI | Selesai | `docs/RUNBOOK.md` |
| 17 | Layar pembuatan PIN saat aktivasi | Diputuskan: ditunda. Tidak ada di desain; sementara PIN awal dan kode pemulihan pertama dicetak CLI | Ditunda | `docs/PROGRESS.md` |
| 18 | Privasi data: ekspor dan hapus data akun | Diputuskan: prosedur manual cukup. Dibangun di sesi 4: `pnpm admin tenant:export` dan `tenant:delete-data` (konfirmasi ganda, audit penyedia), RUNBOOK | Selesai | `docs/RUNBOOK.md`, ARCHITECTURE bagian 8 |
| 19 | Pemantauan dan cadangan terjadwal | Layanan uptime untuk `/health/ready` dan cron cadangan sudah dirinci di `docs/STAGING-CHECKLIST.md` bagian 8 dan 10; tinggal Anda memasangnya di server dan memilih tujuan salinan di luar server | Menunggu | `docs/STAGING-CHECKLIST.md`, `docs/RUNBOOK.md` |
| 20 | CI GitHub | Pastikan Actions aktif dan `pnpm check` hijau di GitHub (belum pernah terlihat berjalan dari sini) | Butuh perangkat | `.github/workflows/ci.yml` |
| 21 | Pendaftaran, tagihan, paket | Ditiadakan (dijual sekali jadi). Pelanggan baru dibuat penjual lewat `pnpm admin` | Selesai | `docs/RUNBOOK.md` |
| 30 | Draf hukum diisi dan ditinjau | Lengkapi semua `[ISI]` di `docs/hukum/KEBIJAKAN-PRIVASI.md` dan `SYARAT-LAYANAN.md` (nama usaha, alamat, harga, retensi, batas tanggung jawab) lalu minta ahli hukum menyesuaikan dengan UU PDP dan perlindungan konsumen | Menunggu | `docs/hukum/` |
| 31 | Nomor dan jam dukungan | Isi `[ISI: ...]` di `docs/pelanggan/FAQ.md`, `PANDUAN-PEMILIK.md`, `PANDUAN-SERAH-TERIMA.md`; putuskan waktu tanggap dukungan | Menunggu | `docs/pelanggan/` |
| 32 | Berbagi struk ke aplikasi cetak (mis. RawBT) | Butuh tombol baru yang tidak ada di desain; sekarang cadangan hanya dialog cetak peramban | Menunggu desain | ARCHITECTURE 9.3 (#14) |
| 33 | Kebijakan retensi data dan cadangan | Tentukan berapa lama data pelanggan dan cadangan disimpan setelah berhenti berlangganan; mengisi kebijakan privasi | Menunggu | `docs/hukum/KEBIJAKAN-PRIVASI.md` |
| 34 | Ulang uji beban pada PostgreSQL asli | `pnpm test:beban` memakai PGlite; angka (229 trx/dtk, tarik data 0,4 dtk) pesimistis tetapi belum nyata | Butuh perangkat | `docs/PERFORMA.md` |

## P2: dapat menyusul

| # | Butir | Catatan | Status |
| --- | --- | --- | --- |
| 22 | Filter tanggal Riwayat dan Audit | Menunggu desain; sekarang hanya hari ini | Menunggu desain |
| 23 | Impor CSV/Excel dan kelola kategori | Menunggu desain; CLI/seed sementara | Menunggu desain |
| 24 | Fase 3: multi-gerai (pembuatan), pecah bayar, refund parsial | Belum ada; skema multi-gerai sudah ada | Ditunda |
| 25 | Selisih jam: offset jam server hanya di memori | Setelah muat ulang offline, kunci PIN kasir memakai jam perangkat sampai snapshot pertama | Ditunda |
| 26 | Pembaca layar nyata, perangkap fokus dialog, `aria-live` galat formulir | `docs/AKSESIBILITAS.md` bagian "Belum dicakup" | Ditunda |
| 27 | Pengaturan lebar kertas 80 mm sudah ada; uji printer 80 mm belum | Bergantung butir 2 | Ditunda |
| 28 | Kas masuk/keluar (`cash.movement`) untuk shift hilang | Diperbaiki di sesi 4: shift pengganti dibuat, catatan kas tidak lagi ditolak | Selesai | `apps/api/src/ketahanan2.test.ts` |
| 29 | Kunci pemulihan PIN 15 menit dapat dipicu pemegang perangkat kasir dengan menebak kode salah 5 kali | Gangguan, bukan pembobolan; pemilik tetap masuk dengan PIN. Risiko diterima | Selesai (diterima) |

Dihapus dari daftar karena sudah selesai atau usang: `pnpm audit` (bersih lewat `overrides` pada `pnpm-workspace.yaml`), anggaran ukuran JS (diawasi otomatis oleh `pnpm build`), dan versi mayor yang tertinggal (React 19, ESLint 10, Vite 7/8, Hono 5, pglite 0.6; dikerjakan satu per satu bila perlu, bukan keputusan Anda).
