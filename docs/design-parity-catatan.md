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
