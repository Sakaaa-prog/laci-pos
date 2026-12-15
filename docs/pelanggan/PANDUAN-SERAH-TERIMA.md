# Panduan Serah Terima (untuk penjual)

Dokumen internal Anda sebagai penjual. Bukan untuk dibagikan apa adanya ke pelanggan. Langkah teknis rinci ada di `docs/RUNBOOK.md` dan `docs/STAGING-CHECKLIST.md`.

## A. Sebelum ke kedai (di kantor/rumah)

1. Pastikan server hidup: `curl -s https://[ISI: domain]/health/ready` menjawab `ready`.
2. Siapkan data pelanggan: nama gerai, zona waktu, jumlah laci, nama dan PIN awal pemilik, daftar kasir, daftar menu dan harga.
3. Buat pelanggan lewat CLI penyedia: `pnpm admin tenant:create --name "[ISI]" --owner-name "[ISI]"`, lalu tautan tablet kasir dengan `pnpm admin device:link --kind register ...` (perintah lengkapnya dicetak oleh `tenant:create`). Catat:
   - tautan aktivasi untuk **tablet kasir** (sekali pakai, berlaku terbatas),
   - tautan aktivasi untuk **HP pemilik**,
   - PIN awal pemilik dan **kode pemulihan pertama** (tercetak sekali oleh CLI).
4. Kirim tautan lewat saluran yang aman, jangan ke grup. Jangan menyimpan PIN atau kode di chat yang lama.
5. Bawa: tablet (lebar minimal 768 px, Android dengan Chrome; iPad tidak didukung untuk kasir offline), charger, printer termal 58/80 mm dan kertas, kabel, lembar kode pemulihan kosong untuk dicatat.

## B. Memasang di kedai

**Tablet kasir**
1. Sambungkan ke Wi-Fi kedai. Aktifkan penyimpanan cukup (>= 2 GB kosong) dan matikan penghemat daya agresif untuk Chrome.
2. Buka tautan aktivasi di Chrome. Muncul layar masuk dengan nama kasir.
3. Tambahkan ke layar utama (menu Chrome > Pasang aplikasi). Buka dari ikon itu seterusnya.
4. Pasangkan printer di pengaturan Bluetooth tablet. Uji **Cetak struk**.
5. Cek: matikan Wi-Fi, buat satu transaksi uji, nyalakan lagi, pastikan terkirim.
6. Satu laci terikat ke **satu** tablet. Tablet kedua butuh laci kedua.

**HP pemilik**
1. Buka tautan aktivasi pemilik di Chrome HP, pasang ke layar utama.
2. Masuk dengan PIN pemilik (butuh internet). Putar HP mendatar untuk menu lengkap.
3. Aktifkan **Aktifkan pemberitahuan void**.
4. Sarankan pemilik memasang kunci layar di HP (HP menyimpan salinan transaksi 30 hari).

**Pengaturan awal (dengan pemilik)**
1. **Pengaturan**: nama, telepon, alamat, teks penutup, lebar kertas, rekening, unggah QRIS. Simpan.
2. **Menu**: periksa dan sesuaikan menu serta harga.
3. **Pengguna**: tambah kasir, jadwal, PIN. Pemilik memberikan PIN sendiri ke kasirnya.
4. **Kode pemulihan**: buat kode, **pemilik menyimpannya** di tempat aman (dicatat tangan atau dicetak). Pastikan Anda tidak menyimpan salinannya.
5. Ganti PIN awal pemilik bila Anda yang menentukannya.

## C. Pelatihan 30 menit

| Menit | Materi |
| --- | --- |
| 0-5 | Kenalan: masuk, buka shift dan modal awal |
| 5-15 | Jual: pilih menu, pilihan ukuran/gula, tahan pesanan, tunai/QRIS/transfer/debit (tekankan: periksa dana masuk dulu), cetak/WhatsApp |
| 15-20 | Offline: matikan internet, jual, nyalakan lagi |
| 20-25 | Kas masuk/keluar, tutup shift, selisih kas |
| 25-30 | Void (kasir mengajukan, pemilik memutuskan), tanya jawab, serahkan `PANDUAN-KASIR.md`, `PANDUAN-PEMILIK.md`, `FAQ.md` |

Untuk pemilik (10 menit tambahan): Beranda dan laporan, Menu, Pengguna, buka kunci, Audit, kode pemulihan.

## D. Checklist hari pertama

- [ ] Tablet terpasang di layar utama, masuk berhasil dengan semua kasir
- [ ] HP pemilik masuk dan pemberitahuan void aktif
- [ ] Printer mencetak; lebar kertas sesuai
- [ ] Transaksi uji tunai, QRIS, transfer, debit; semuanya tampil di Riwayat
- [ ] Uji offline berhasil dan terkirim kembali
- [ ] Rekening dan QRIS benar (pelanggan diminta memindai kode uji)
- [ ] Kode pemulihan dibuat dan **disimpan pemilik**
- [ ] Transaksi uji di-void dan disetujui oleh pemilik (transaksi tidak pernah dihapus; catat transaksi uji agar tidak membingungkan laporan hari pertama)
- [ ] Pemilik tahu cara menghubungi dukungan: [ISI: nomor dukungan]
- [ ] Besok: telepon pemilik, cek apakah shift ditutup dan tidak ada transaksi tertunda (RUNBOOK: pemantauan)

## E. Setelah serah terima

- Hari 1, 3, dan 7: tanyakan kendala, periksa selisih kas dan baris Audit yang "perlu ditinjau".
- Catat tanggal serah terima, nomor tablet, dan tanggal cadangan terakhir di catatan pelanggan Anda.
- Dukungan: [ISI: nomor dukungan], jam layanan [ISI: jam]. Waktu tanggap: [ISI].
- Permintaan reset PIN: ikuti prosedur verifikasi di RUNBOOK (minimal tiga bukti, semuanya dicatat di audit penyedia). Jangan reset lewat chat tanpa verifikasi.
