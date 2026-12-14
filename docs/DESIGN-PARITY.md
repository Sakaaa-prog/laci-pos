# Kesesuaian teks dengan desain

Dibuat oleh `node scripts/design-parity.mjs` (tidak bagian dari `pnpm check`). Skrip mengekstrak teks yang terlihat dan literal teks dari
`docs/design/Main.dc.html` dan `Owner.dc.html`, memecahnya pada placeholder `{{...}}`, lalu memeriksa apakah tiap potongan muncul
(tanpa membedakan spasi ganda) di `apps/web/src` atau `packages/shared/src` (kode dan tes). Potongan yang "hilang" belum tentu salah: bisa
berupa teks yang dirakit dari data, teks simulasi desain (mis. nama gerai contoh), atau teks yang memang berbeda. Laporan ini hanya
menandai; perbaikan teks dilakukan hanya bila jelas salah ketik.

## Ringkasan

| Berkas desain | Potongan teks | Ada di kode | Beda huruf besar/kecil saja | Tidak ditemukan |
| --- | ---: | ---: | ---: | ---: |
| Main.dc.html | 466 | 453 | 2 | 11 |
| Owner.dc.html | 58 | 47 | 0 | 11 |

Total 524 potongan; 22 tidak ditemukan.

## Tablet kasir dan pemilik (Main) (Main.dc.html)

### Layar/blok: `(skrip: teks dinamis, toast, data contoh)` (7)

- [skrip] Mie Goreng
- [skrip] Pilih alasan terlebih dahulu.
- [skrip] PIN pemilik tidak sesuai.
- [skrip] , disetujui
- [skrip] telah di-void dan tercatat di log audit.
- [skrip] · Pembayaran:
- [skrip] · Ref:

### Layar/blok: `(umum)` (1)

- [teks] Laci — Layar kasir

### Layar/blok: `inApp` (1)

- [title] Simulasi: ketuk untuk beralih online dan offline

### Layar/blok: `isBeranda` (1)

- [teks] 2026 · dalam juta rupiah

### Layar/blok: `isLogin` (1)

- [teks] Untuk prototipe: PIN Dimas 1111, PIN Rina 2222, PIN Pemilik 9999. Kode pemulihan belum dibuat; buat di Pengaturan.

### Hanya beda huruf besar/kecil (2)

- Tersinkron ((skrip: teks dinamis, toast, data contoh))
- Tertunda ((skrip: teks dinamis, toast, data contoh))

## HP pemilik (Owner) (Owner.dc.html)

### Layar/blok: `(skrip: teks dinamis, toast, data contoh)` (7)

- [skrip] Pelanggan membatalkan pesanan dan pindah ke meja lain karena menunggu terlalu lama
- [skrip] Latte (6)
- [skrip] Nasi Goreng (4)
- [skrip] Kopi Susu (38)
- [skrip] Latte (31)
- [skrip] Nasi Goreng (27)
- [skrip] transaksi di 3 gerai

### Layar/blok: `(umum)` (4)

- [teks] Laci — Ringkasan pemilik
- [teks] Semua gerai · Jum 11 Des 2026
- [title] Simulasi: ketuk untuk beralih online dan offline
- [teks] Data contoh untuk prototipe.

## Catatan peninjauan (ditulis tangan, disertakan skrip di akhir laporan)

Hasil pemeriksaan butir yang tidak ditemukan. Tidak ada salah ketik yang jelas, jadi tidak ada teks UI yang diubah. Perbedaan di bawah hanya dilaporkan.

| Teks desain | Penyebab | Tindakan |
| --- | --- | --- |
| "Masuk ke Kedai Pelita" | Nama usaha dirakit dari data tenant (`Masuk ke {nama}`). | Tidak ada; sama. |
| "2026 · dalam juta rupiah" | Tahun dirakit dari data. | Tidak ada; sama. |
| "Untuk prototipe: PIN Dimas 1111, …" dan "Data contoh untuk prototipe." | Catatan khusus prototipe desain. | Sengaja tidak ada di aplikasi. |
| "Simulasi: ketuk untuk beralih online dan offline" | Tombol simulasi prototipe; aplikasi memakai status jaringan nyata. | Sengaja tidak ada. |
| Toast "Mode offline: transaksi disimpan di perangkat dan disinkronkan otomatis.", "N transaksi berhasil disinkronkan ke server.", "Koneksi kembali online." | Muncul di desain saat tombol simulasi dialihkan. | **Dibangun (T5)**: satu toast per perubahan status jaringan nyata (`useNetworkToasts`). Tidak ada perbedaan tersisa. |
| Baris merah di rincian Riwayat: "Void: {alasan} · disetujui {nama pemilik}" | Tidak ada di desain terbaru (`Main.dc.html`); tersisa hanya sebagai kode mati di prototipe. | Tidak dibangun dan dijaga tes `kebersihan-desain.test.ts`. |
| "· Pelanggan: {nama}" dan data contoh "Bu Ratna" | Sisa prototipe; fitur pelanggan ditiadakan. | Tidak dibangun; dijaga tes `kebersihan-desain.test.ts`. |
| "Pilih alasan terlebih dahulu." dan "PIN pemilik tidak sesuai." | Sisa alur lama di prototipe (diganti `enterVoid` yang memakai "Pilih atau tulis alasan terlebih dahulu." dan "PIN tidak sesuai. Silakan coba kembali."). | Tidak ada; aplikasi mengikuti alur terbaru. |
| "Void: …" / "Tersinkron" / "Tertunda" (beda huruf besar/kecil) | Label chip yang didefinisikan di desain (`stT`) tetapi tidak dipakai di markup; aplikasi memakai "Void" di filter dan tag. | Tidak ada. |
| "Mie Goreng", "Pisang Goreng" | Data contoh produk prototipe. | Tidak ada. |
| "Laci — Layar kasir", "Laci — Ringkasan pemilik", `!doctype html>` | Judul dokumen prototipe dan artefak ekstraksi. | Tidak ada. |
| Owner: "Latte (6)", "Nasi Goreng (4)", "transaksi di 3 gerai", alasan panjang | Data contoh prototipe; aplikasi merakit dari laporan server. | Tidak ada. |

| "Kode pemulihan belum dibuat; buat di Pengaturan." (catatan layar masuk pemilik) | Dirakit dari status kode pemulihan nyata, ditambahkan ke catatan prototipe. | Tidak ada; sama. |
