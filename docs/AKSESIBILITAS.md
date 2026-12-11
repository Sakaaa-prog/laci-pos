# Aksesibilitas

Pemeriksaan otomatis: `e2e/aksesibilitas.spec.ts` (axe-core lewat `@axe-core/playwright`, aturan WCAG 2.0/2.1/2.2 A dan AA ditambah praktik terbaik) pada layar masuk (sebelum dan sesudah memilih pengguna), Shift (tanpa shift dan berjalan), Jual (kosong dan berisi), Riwayat, Ringkasan, Menu (daftar dan formulir), Pengguna (daftar dan formulir), Audit di tablet 1180×780, dan Ringkasan bisnis HP pemilik di 390 px. Uji gagal bila ada pelanggaran selain yang tercantum di `DILAPORKAN` (kini hanya `color-contrast`) atau bila ada target sentuh terlihat lebih kecil dari 44 px. `A11Y_REPORT=1` menulis ringkasan ke `e2e/test-results/axe.json`.

## Hasil

Setelah perbaikan: **0 pelanggaran** pada 16 keadaan layar, dan 0 target sentuh di bawah 44 px (pengecualian: isian berkas foto tersembunyi 1×1 px yang dipicu tombol "Pilih foto").

Sebelum perbaikan axe menemukan di hampir semua layar: tidak ada landmark `main`, tidak ada judul tingkat 1, konten di luar landmark (`region`; 73 simpul di layar Menu), `aria-label` pada elemen tanpa peran (titik PIN), dan wilayah gulir yang tidak bisa difokus lewat papan ketik (Riwayat pemilik, Ringkasan).

## Perbaikan (tanpa mengubah tampilan)

| Perubahan | Berkas | Alasan |
| --- | --- | --- |
| Area isi dibungkus `<main>` (kelas sama) | `app/Shell.tsx`, `features/login/LoginScreen.tsx` | landmark utama dan `region` |
| Nama usaha di bilah atas dan judul layar masuk menjadi `<h1>` dengan kelas yang sama (`m-0`) | `app/Shell.tsx`, `LoginScreen.tsx` | judul tingkat 1 |
| `role="img"` pada penanda titik PIN yang punya `aria-label` ("n dari 4 digit") | `ui/PinPad.tsx` | atribut ARIA hanya sah pada elemen beperan |
| `tabIndex={0}` pada wilayah gulir Riwayat dan Ringkasan | `RiwayatScreen.tsx`, `RingkasanScreen.tsx` | bisa digulir dengan papan ketik |
| `aria-modal="true"` dan tombol Escape menutup formulir menu dan formulir pengguna | `MenuScreen.tsx`, `UsersScreen.tsx` | dialog dapat ditutup dari papan ketik (sama dengan ketukan di area gelap) |

Tidak ada teks UI baru dan tidak ada perubahan tata letak atau warna. Escape menutup formulir adalah perilaku papan ketik tambahan (bukan fitur baru) dan dicatat di ARCHITECTURE 9.3.

## Kontras warna (hanya dilaporkan)

axe tidak melaporkan pelanggaran kontras, dan menandai 2 simpul "tidak dapat dipastikan" (Jual dengan keranjang, HP pemilik; biasanya teks di atas gradien/foto). Hitungan tangan pasangan warna utama desain (rasio WCAG; AA teks biasa ≥ 4,5):

| Pasangan | Rasio |
| --- | ---: |
| Teks utama `#1B2421` di putih | 15,9 |
| Teks redup `#55625C` di putih / di latar `#EEF0EE` | 6,4 / 5,6 |
| Putih di aksen `#0B6E4F` | 6,3 |
| Teks navigasi `#C9D3CE` di `#1B2421` | 10,4 |
| Chip Tersinkron `#0B5B42` di `#DCEFE8` | 6,8 |
| Chip Tertunda `#7A4300` di `#FBEBD0` | 6,8 |
| Chip Void `#A3231B` di `#FBE3E1` | 6,1 |
| Merah void `#A3231B` di putih | 7,5 |

Semua memenuhi AA. Tidak ada warna yang diubah.

## Belum dicakup (perlu uji manual atau keputusan)

- Pembaca layar sungguhan (TalkBack/NVDA) belum dicoba; axe hanya menangkap sebagian masalah.
- Perangkap fokus di dalam dialog (Tab bisa keluar dari formulir ke latar) belum diterapkan; ini perubahan perilaku yang lebih besar.
- Dialog lain (struk, void, tutup shift, lembar PIN HP) belum dipindai axe; layar utama sudah.
- Pengumuman perubahan (toast) memakai `role="status"` (sudah ada); teks galat formulir belum memakai `aria-live`/`aria-describedby`.
- Nilai "simpul tidak dapat dipastikan" pada kontras: periksa manual di perangkat.
