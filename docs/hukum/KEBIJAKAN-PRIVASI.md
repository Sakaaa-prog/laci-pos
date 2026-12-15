# Kebijakan Privasi Laci (DRAF)

> **PERHATIAN: INI DRAF, BUKAN NASIHAT HUKUM.** Dokumen ini template yang disusun dari cara kerja aplikasi saat ini. **Wajib ditinjau oleh ahli hukum** dan disesuaikan dengan Undang-Undang Pelindungan Data Pribadi (UU PDP, UU No. 27 Tahun 2022), peraturan turunannya, dan keadaan usaha Anda sebelum dipakai. Bagian bertanda **[ISI]** harus Anda lengkapi. Jangan mengarang nama perusahaan, alamat, atau angka; kosongkan sampai ada yang benar.
>
> Terakhir diperbarui: [ISI: tanggal]. Versi: [ISI].

## 1. Siapa kami

Laci dikelola oleh **[ISI: nama badan usaha/perorangan penyedia]**, beralamat di **[ISI: alamat]**, kontak **[ISI: email dan nomor dukungan]** ("Penyedia"). Dalam kebijakan ini, **Pelanggan** adalah pemilik kedai yang memakai Laci, dan **Pengguna** adalah orang yang masuk ke aplikasi (pemilik, manajer, kasir).

**Peran:** Untuk data transaksi dan data pelanggan akhir kedai, Pelanggan menentukan tujuan dan Penyedia memprosesnya atas nama Pelanggan (pemroses data). Untuk data akun Pengguna dan pengoperasian layanan, Penyedia mengurus sendiri. **[ISI: konfirmasi peran dengan ahli hukum.]**

## 2. Data apa yang kami simpan

| Kelompok | Isi | Dari mana |
| --- | --- | --- |
| Data gerai | Nama gerai, alamat, telepon, teks penutup struk, lebar kertas, zona waktu | Diisi pemilik di Pengaturan |
| Data pembayaran gerai | Nama bank, nomor rekening, atas nama, gambar QRIS statis | Diisi pemilik di Pengaturan |
| Data Pengguna | Nama, peran, jadwal shift, **PIN dalam bentuk acak (hash), bukan PIN asli**, status aktif/terkunci | Diisi pemilik |
| Data penjualan | Daftar item, harga, jumlah, diskon, total, metode bayar (tunai/QRIS/debit/transfer), nomor referensi pembayaran (mis. 4 digit akhir kartu atau referensi transfer), nama kasir, waktu | Diinput kasir |
| Data shift dan kas | Modal awal, kas masuk/keluar beserta catatan, hasil hitung kas, selisih | Diinput kasir |
| Log audit | Peristiwa (masuk, shift, perubahan menu/pengguna/pengaturan, void) dengan nama pelaku dan waktu. Tidak memuat PIN. Nomor rekening di log dimasker. | Otomatis |
| Data perangkat | Nama perangkat, jenis (kasir/pemilik), waktu terakhir terlihat, hash token; langganan notifikasi (alamat layanan notifikasi peramban) bila pemilik mengaktifkan | Otomatis |
| Menu | Nama, harga, kategori, foto produk | Diisi pemilik |
| Log teknis server | Satu baris per permintaan: metode, jalur, status, durasi, ID permintaan. **Tanpa isi permintaan, PIN, token, atau data transaksi.** | Otomatis |

**Yang tidak kami kumpulkan:** data pelanggan akhir kedai (nama, nomor telepon, alamat), data stok, data utang, lokasi, kamera, atau kontak. Laci tidak memakai pelacak iklan. **[ISI: konfirmasi bila ada fitur baru.]**

Di tablet dan HP, data transaksi juga tersimpan secara lokal di penyimpanan peramban agar aplikasi bisa bekerja tanpa internet. HP pemilik menyimpan salinan transaksi 30 hari terakhir.

## 3. Untuk apa kami memakai data

- Menjalankan layanan: mencatat penjualan, menghitung kas dan laporan, menyinkronkan antar perangkat, mencetak struk.
- Keamanan: mencegah akses tidak sah, mendeteksi penyalahgunaan, menyimpan jejak audit.
- Dukungan: membantu Pelanggan memulihkan akses dan menyelesaikan masalah.
- Pencadangan dan pemulihan bencana.
- Kewajiban hukum yang berlaku. **[ISI]**

Kami tidak menjual data dan tidak memakainya untuk iklan. **[ISI: konfirmasi dasar hukum pemrosesan per tujuan menurut UU PDP.]**

## 4. Dengan siapa data dibagikan

- Penyedia infrastruktur (server dan penyimpanan objek/cadangan): **[ISI: nama penyedia, lokasi server]**.
- Layanan notifikasi peramban (hanya bila diaktifkan; isinya tanpa nominal dan tanpa nama).
- Pihak berwenang bila diwajibkan hukum.
- **[ISI: daftar lain bila ada, mis. penyedia pembayaran bila kelak digunakan.]**

Transfer data ke luar negeri: **[ISI: ya/tidak, dan dasar perlindungannya]**.

## 5. Berapa lama data disimpan

| Data | Retensi |
| --- | --- |
| Transaksi, shift, kas, audit | Selama Pelanggan memakai layanan dan **[ISI: mis. N tahun]** setelahnya, atau sesuai kewajiban pembukuan/perpajakan **[ISI]**. Transaksi tidak dihapus; void hanya mengubah status. |
| Data akun dan pengaturan | Selama layanan aktif |
| Cadangan | **[ISI: mis. N hari/bulan]** lalu dihapus |
| Log teknis server | **[ISI: mis. 30 hari]** |
| Setelah Pelanggan berhenti | Data diekspor untuk Pelanggan lalu dihapus dalam **[ISI]** hari, kecuali ada kewajiban menyimpan |

## 6. Hak Pelanggan dan Pengguna

Sesuai UU PDP, Anda berhak antara lain: mengakses dan memperoleh salinan data, memperbaiki data yang salah, meminta penghapusan atau pengakhiran pemrosesan, menarik persetujuan, dan mengajukan keberatan. **[ISI: daftar hak final dan batasannya menurut ahli hukum.]**

- **Ekspor:** Penyedia dapat menyerahkan seluruh data gerai Anda dalam berkas CSV/JSON (transaksi, shift, menu, pengguna tanpa PIN, audit) atas permintaan.
- **Hapus:** Penyedia dapat menghapus seluruh data gerai atas permintaan tertulis dari pemilik yang sudah diverifikasi. Penghapusan **tidak dapat dibatalkan** dan dicatat di log penyedia. Salinan di cadangan hilang sesuai masa retensi cadangan.
- Cara mengajukan: hubungi **[ISI: kontak]**. Kami menanggapi dalam **[ISI]** hari kerja.

## 7. Keamanan

PIN disimpan sebagai hash, tidak pernah dalam bentuk asli. Isolasi data antar pelanggan di tingkat basis data. Komunikasi terenkripsi (HTTPS). Akses pemilik memerlukan PIN yang diverifikasi server. Log audit tidak dapat diubah. Perangkat hilang dapat dicabut. Cadangan terjadwal **[ISI: lokasi dan enkripsi cadangan]**. Tidak ada sistem yang sepenuhnya aman; bila terjadi insiden yang berdampak pada data pribadi, kami akan memberi tahu Pelanggan dan pihak berwenang sesuai ketentuan **[ISI: jangka waktu menurut UU PDP]**.

Anda juga bertanggung jawab menjaga PIN dan perangkat Anda, dan memasang kunci layar.

## 8. Anak-anak

Layanan ditujukan untuk usaha. Kami tidak sengaja memproses data anak. **[ISI]**

## 9. Perubahan kebijakan

Perubahan material diberitahukan kepada Pelanggan **[ISI: cara dan jangka waktu]**.

## 10. Kontak

**[ISI: nama pejabat/penanggung jawab pelindungan data, email, telepon, alamat]**
