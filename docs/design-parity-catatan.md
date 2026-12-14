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
