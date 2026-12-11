# Kesesuaian teks dengan desain

Dibuat oleh `node scripts/design-parity.mjs` (tidak bagian dari `pnpm check`). Skrip mengekstrak teks yang terlihat dan literal teks dari
`docs/design/Main.dc.html` dan `Owner.dc.html`, memecahnya pada placeholder `{{...}}`, lalu memeriksa apakah tiap potongan muncul
(tanpa membedakan spasi ganda) di `apps/web/src` atau `packages/shared/src` (kode dan tes). Potongan yang "hilang" belum tentu salah: bisa
berupa teks yang dirakit dari data, teks simulasi desain (mis. nama gerai contoh), atau teks yang memang berbeda. Laporan ini hanya
menandai; perbaikan teks dilakukan hanya bila jelas salah ketik.

## Ringkasan

| Berkas desain | Potongan teks | Ada di kode | Beda huruf besar/kecil saja | Tidak ditemukan |
| --- | ---: | ---: | ---: | ---: |
| Main.dc.html | 380 | 358 | 3 | 19 |
| Owner.dc.html | 58 | 47 | 0 | 11 |

Total 438 potongan; 30 tidak ditemukan.

## Tablet kasir dan pemilik (Main) (Main.dc.html)

### Layar/blok: `(skrip: teks dinamis, toast, data contoh)` (14)

- [skrip] Mie Goreng
- [skrip] Pisang Goreng
- [skrip] Bu Ratna
- [skrip] Pilih alasan terlebih dahulu.
- [skrip] PIN pemilik tidak sesuai.
- [skrip] · disetujui
- [skrip] , disetujui
- [skrip] telah di-void dan tercatat di log audit.
- [skrip] transaksi berhasil disinkronkan ke server.
- [skrip] Koneksi kembali online.
- [skrip] Mode offline: transaksi disimpan di perangkat dan disinkronkan otomatis.
- [skrip] · Pembayaran:
- [skrip] · Ref:
- [skrip] · Pelanggan:

### Layar/blok: `(umum)` (1)

- [teks] Laci — Layar kasir

### Layar/blok: `inApp` (1)

- [title] Simulasi: ketuk untuk beralih online dan offline

### Layar/blok: `isBeranda` (1)

- [teks] 2026 · dalam juta rupiah

### Layar/blok: `isLogin` (2)

- [teks] Masuk ke Kedai Pelita
- [teks] Untuk prototipe: PIN Dimas 1111, PIN Rina 2222, PIN Pemilik 9999.

### Hanya beda huruf besar/kecil (3)

- Void: ((skrip: teks dinamis, toast, data contoh))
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
| Toast "Mode offline: transaksi disimpan di perangkat dan disinkronkan otomatis.", "N transaksi berhasil disinkronkan ke server.", "Koneksi kembali online." | Muncul di desain saat tombol simulasi dialihkan. Aplikasi nyata hanya memperbarui pil jaringan dan hitungan tertunda. | **Perbedaan desain-vs-aplikasi:** bila pemilik ingin toast ini pada perubahan jaringan nyata, perlu persetujuan (menambah perilaku baru). Dicatat di DAFTAR-MENUNGGU. |
| Baris merah di rincian Riwayat: "Void: {alasan} · disetujui {nama pemilik}" (`r.voidInfo`, desain baris 206 dan 908) | Aplikasi menampilkan tag "Void disetujui" dan banner pada struk, tetapi tidak menampilkan baris rincian alasan dan penyetuju di baris Riwayat yang dibuka. Datanya ada (permintaan void menyimpan alasan dan pemutus). | **Perbedaan desain-vs-aplikasi**; dilaporkan, tidak diubah otomatis karena mengubah tampilan. |
| "· Pelanggan: {nama}" pada rincian transaksi dan data contoh "Bu Ratna" | Desain prototipe menyimpan nama pelanggan; PRD dan CLAUDE.md menetapkan tanpa pelanggan. | Desain menang menurut aturan, tetapi fitur pelanggan tidak ada di layar mana pun (tidak ada kolom isian); dilaporkan. |
| "Pilih alasan terlebih dahulu." dan "PIN pemilik tidak sesuai." | Sisa alur lama di prototipe (diganti `enterVoid` yang memakai "Pilih atau tulis alasan terlebih dahulu." dan "PIN tidak sesuai. Silakan coba kembali."). | Tidak ada; aplikasi mengikuti alur terbaru. |
| "Void: …" / "Tersinkron" / "Tertunda" (beda huruf besar/kecil) | Label chip yang didefinisikan di desain (`stT`) tetapi tidak dipakai di markup; aplikasi memakai "Void" di filter dan tag. | Tidak ada. |
| "Mie Goreng", "Pisang Goreng" | Data contoh produk prototipe. | Tidak ada. |
| "Laci — Layar kasir", "Laci — Ringkasan pemilik", `!doctype html>` | Judul dokumen prototipe dan artefak ekstraksi. | Tidak ada. |
| Owner: "Latte (6)", "Nasi Goreng (4)", "transaksi di 3 gerai", alasan panjang | Data contoh prototipe; aplikasi merakit dari laporan server. | Tidak ada. |
