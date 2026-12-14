import { expect, test, type Page } from "@playwright/test";
import { activateDevice, API, configurePayments, login, waitForServiceWorker } from "./helpers";

const stats = async () => (await (await fetch(`${API}/__dev/stats`)).json()) as { transactions: number; shifts: number; audit: number; payments: number };

async function openShiftAs(page: Page, name: string, pin: string) {
  await login(page, name, pin);
  await page.getByRole("button", { name: "Buka shift" }).click();
  await expect(page.getByRole("status")).toHaveText("Shift dibuka. Selamat bertugas.");
}

test.beforeEach(async ({ page }) => {
  await activateDevice(page);
  await page.goto("/");
});

test("buka shift lalu penjualan tunai pertama: tiga ketukan, tersimpan di server tepat sekali", async ({ page }) => {
  const before = await stats();
  await login(page, "Dimas Pratama", "1111");
  // kasir tanpa shift mendarat di layar Shift dengan formulir desain
  await expect(page.getByText("Hitung kas awal di laci sebelum membuka shift.")).toBeVisible();
  await expect(page.getByLabel("Modal awal laci")).toHaveValue("200000");
  await page.getByRole("button", { name: "Buka shift" }).click();
  await expect(page.getByText(/Kasir: Dimas Pratama · Shift Pagi sejak \d{2}:\d{2}/)).toBeVisible();

  await page.getByRole("button", { name: /Es Teh Manis/ }).click();
  await expect(page.getByText("Keranjang kosong.")).toHaveCount(0);
  const bayar = page.getByRole("button", { name: "Bayar Rp8.000" });
  await expect(bayar).toBeEnabled();

  // tepat tiga ketukan setelah item masuk keranjang
  await bayar.click();
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Terima tunai" }).click();

  const dialog = page.getByRole("dialog", { name: "Pembayaran berhasil" });
  await expect(dialog).toContainText("#1 ·");
  await expect(dialog).toContainText("Tunai");
  await expect(dialog.getByText("Kembalian")).toBeVisible();
  await expect(dialog).toContainText("Rp0");
  await dialog.getByRole("button", { name: "Transaksi baru" }).click();
  await expect(page.getByText("Keranjang kosong.")).toBeVisible();

  await expect.poll(async () => (await stats()).transactions - before.transactions, { timeout: 30_000 }).toBe(1);
  const after = await stats();
  expect(after.shifts - before.shifts).toBe(1);
  expect(after.payments - before.payments).toBe(1);
  // login dan shift dibuka; di luar jadwal Pagi (07:00-15:00) ada satu baris tambahan "Login di luar jadwal", jadi hasil tidak bergantung jam uji
  expect([2, 3]).toContain(after.audit - before.audit);
});

test("produk bermodifier: lembar pilihan, harga, dan detail baris", async ({ page }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await page.getByRole("button", { name: /Kopi Susu/ }).click();
  const sheet = page.getByRole("dialog", { name: "Pilihan produk" });
  await expect(sheet.getByText("Ukuran")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Tambah · Rp22.000" })).toBeVisible();
  await sheet.getByRole("button", { name: "Besar +4rb" }).click();
  await sheet.getByRole("button", { name: "Kurang", exact: true }).click();
  await sheet.getByRole("button", { name: "Shot tambahan +5rb" }).click();
  await sheet.getByRole("button", { name: "Tambah · Rp31.000" }).click();
  await expect(page.getByText("Besar · gula kurang · +Shot tambahan")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bayar Rp31.000" })).toBeVisible();
  // pengurangan sampai nol menghapus baris dan menawarkan Urungkan
  await page.getByRole("button", { name: "Kurangi" }).click();
  await expect(page.getByRole("status")).toContainText("Kopi Susu dihapus dari pesanan");
  await page.getByRole("button", { name: "Urungkan" }).click();
  await expect(page.getByText("Besar · gula kurang · +Shot tambahan")).toBeVisible();
});

test("tanpa shift pembayaran terkunci; shift kasir lain memblokir pembukaan shift", async ({ page }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page.getByText("Anda telah keluar. Shift Dimas Pratama masih berjalan; tutup shift sebelum serah terima.")).toBeVisible();
  await login(page, "Rina Lestari", "2222");
  await expect(page.getByText("Shift Dimas Pratama masih berjalan. Satu laci hanya dapat memiliki satu shift aktif; shift sebelumnya harus ditutup lebih dulu.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Buka shift" })).toBeDisabled();
  await page.getByRole("button", { name: "Jual" }).click();
  await page.getByRole("button", { name: /Es Teh Manis/ }).click();
  await expect(page.getByRole("button", { name: "Buka shift terlebih dahulu" })).toBeDisabled();
});

test("penjualan saat offline tersimpan lokal dan terkirim setelah online", async ({ page, context }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await expect.poll(async () => (await stats()).shifts).toBeGreaterThan(0);
  await waitForServiceWorker(page);
  const before = await stats();
  await context.setOffline(true);
  await page.getByRole("button", { name: /Air Mineral/ }).click();
  await page.getByRole("button", { name: "Bayar Rp5.000" }).click();
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Terima tunai" }).click();
  await expect(page.getByRole("dialog", { name: "Pembayaran berhasil" })).toBeVisible();
  await page.getByRole("button", { name: "Transaksi baru" }).click();
  await new Promise((r) => setTimeout(r, 1500));
  expect((await stats()).transactions).toBe(before.transactions);
  // Satu toast saat jaringan putus (teks desain)...
  await expect(page.getByText("Mode offline: transaksi disimpan di perangkat dan disinkronkan otomatis.")).toBeVisible({ timeout: 20_000 });

  await context.setOffline(false);
  await expect.poll(async () => (await stats()).transactions - before.transactions, { timeout: 45_000 }).toBe(1);
  // ...dan satu toast setelah transaksi tertunda terkirim.
  await expect(page.getByText("1 transaksi berhasil disinkronkan ke server.")).toBeVisible({ timeout: 45_000 });
});

test("pil jaringan mengikuti koneksi sungguhan dan antrean tahan muat ulang saat offline", async ({ page, context }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await waitForServiceWorker(page);
  await expect(page.getByText("Online", { exact: true })).toBeVisible();
  const before = await stats();
  await context.setOffline(true);
  await page.getByRole("button", { name: /Air Mineral/ }).click();
  await page.getByRole("button", { name: "Bayar Rp5.000" }).click();
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Terima tunai" }).click();
  await expect(page.getByRole("dialog", { name: "Pembayaran berhasil" })).toContainText("Tersimpan di perangkat");
  await expect(page.getByText(/Offline · \d+ tertunda/)).toBeVisible({ timeout: 20_000 });

  // aplikasi dimuat ulang (mirip ditutup paksa) saat masih offline: antrean tetap ada
  await page.reload();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toHaveCount(0); // sesi kasir dengan shift berjalan bertahan setelah muat ulang
  await expect(page.getByText(/Offline · \d+ tertunda/)).toBeVisible({ timeout: 20_000 });
  expect((await stats()).transactions).toBe(before.transactions);

  await context.setOffline(false);
  await expect(page.getByText("Online", { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect.poll(async () => (await stats()).transactions - before.transactions, { timeout: 45_000 }).toBe(1);
});

test("cari, kategori, tampilan ringkas, diskon persen, tahan dan panggil pesanan", async ({ page }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await page.getByLabel("Cari produk atau pindai barcode").fill("zzzz");
  await expect(page.getByText("Produk tidak ditemukan. Ubah kata kunci atau pilih kategori Semua.")).toBeVisible();
  await page.getByLabel("Cari produk atau pindai barcode").fill("teh");
  await expect(page.getByRole("button", { name: /Es Teh Manis/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Kopi Susu/ })).toHaveCount(0);
  await page.getByLabel("Cari produk atau pindai barcode").fill("");
  await page.getByRole("button", { name: "Makanan", exact: true }).click();
  await expect(page.getByRole("button", { name: /Es Teh Manis/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Semua", exact: true }).click();
  await page.getByRole("button", { name: "Tampilan dengan foto" }).click();
  await expect(page.getByRole("button", { name: "Tampilan ringkas" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Es Teh Manis/ })).toHaveCSS("height", "84px");

  await page.getByRole("button", { name: /Es Teh Manis/ }).click();
  await page.getByLabel("Diskon dalam persen").fill("10x");
  await expect(page.getByLabel("Diskon dalam persen")).toHaveValue("10");
  await expect(page.getByText("Diskon 10%", { exact: true })).toBeVisible();
  await expect(page.getByText("-Rp800")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bayar Rp7.200" })).toBeVisible();
  await page.getByLabel("Diskon dalam persen").fill("150");
  await expect(page.getByLabel("Diskon dalam persen")).toHaveValue("100");
  await expect(page.getByRole("button", { name: "Bayar Rp0" })).toBeVisible();
  await page.getByLabel("Diskon dalam persen").fill("");
  await expect(page.getByRole("button", { name: "Bayar Rp8.000" })).toBeVisible();

  await page.getByRole("button", { name: "Tahan pesanan" }).click();
  await expect(page.getByRole("status")).toHaveText("Pesanan ditahan. Dapat dipanggil kembali dari Antrean.");
  await expect(page.getByText("Keranjang kosong.")).toBeVisible();
  await page.getByRole("button", { name: "#1 · 1 item" }).click();
  await expect(page.getByRole("button", { name: "Bayar Rp8.000" })).toBeVisible();
  await expect(page.getByText("Antrean:")).toHaveCount(0);

  // antrean dan keranjang dikosongkan saat keluar
  await page.getByRole("button", { name: "Tahan pesanan" }).click();
  await page.getByRole("button", { name: "Keluar" }).click();
  await login(page, "Dimas Pratama", "1111");
  await expect(page.getByText("Antrean:")).toHaveCount(0);
  await expect(page.getByText("Keranjang kosong.")).toBeVisible();
});

const lastPayments = async () => ((await (await fetch(`${API}/__dev/stats`)).json()) as { lastPayments: { method: string; reference: string | null; provider_ref: string | null; confirmed_by_name: string | null }[] }).lastPayments;

async function toPay(page: Page, product: RegExp, total: string) {
  await page.getByRole("button", { name: product }).click();
  await page.getByRole("button", { name: `Bayar ${total}` }).click();
}

test("debit dan transfer wajib referensi dan tersimpan di server", async ({ page }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "Debit", exact: true }).click();
  await expect(page.getByText("Pembayaran debit melalui mesin EDC")).toBeVisible();
  await expect(page.getByText("Proses pembayaran sebesar Rp8.000 pada mesin EDC")).toBeVisible();
  const confirm = page.getByRole("button", { name: "Pembayaran debit disetujui" });
  await expect(confirm).toBeDisabled();
  await page.getByLabel("Nomor referensi atau 4 digit akhir kartu").fill("4821");
  await confirm.click();
  const dlg = page.getByRole("dialog", { name: "Pembayaran berhasil" });
  await expect(dlg).toContainText("Debit");
  await expect(dlg.getByText("Total dibayar")).toBeVisible();
  await dlg.getByRole("button", { name: "Transaksi baru" }).click();
  await expect.poll(async () => (await lastPayments())[0]?.reference, { timeout: 30_000 }).toBe("4821");

  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(page.getByText("Minta pelanggan mentransfer Rp8.000 ke rekening di bawah. Konfirmasi setelah dana tercatat pada mutasi rekening.")).toBeVisible();
  await expect(page.getByText("Rekening belum diatur. Minta pemilik mengisinya di layar Pengaturan.")).toBeVisible();
  await page.getByLabel("Nama pengirim atau nomor referensi").fill("Transfer Bu Maya");
  await page.getByRole("button", { name: "Dana transfer telah diterima" }).click();
  await page.getByRole("button", { name: "Transaksi baru" }).click();
  await expect.poll(async () => (await lastPayments())[0]?.reference, { timeout: 30_000 }).toBe("Transfer Bu Maya");
});

test("transfer menampilkan rekening dari Pengaturan dan nomor dapat disalin", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await configurePayments(page);
  await openShiftAs(page, "Dimas Pratama", "1111");
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(page.getByText("BCA · a.n. Kedai Pelita")).toBeVisible();
  await expect(page.getByText("1234 5678 90", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Salin nomor" }).click();
  await expect(page.getByText("Nomor rekening disalin.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("1234567890");
});

test("QRIS statis: belum diatur menonaktifkan konfirmasi; setelah diatur tampil gambar, jalan offline, dan kasir pengonfirmasi tercatat", async ({ page, context }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "QRIS", exact: true }).click();
  await expect(page.getByText("QRIS belum diatur. Minta pemilik mengunggah kode QRIS di layar Pengaturan, atau gunakan metode lain.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Dana QRIS telah diterima" })).toBeDisabled();
  await page.getByRole("button", { name: "Batal" }).click();
  await page.getByRole("button", { name: "Keluar" }).click();

  await configurePayments(page, { qris: true });
  await login(page, "Dimas Pratama", "1111"); // shift masih berjalan, langsung ke layar Jual
  await waitForServiceWorker(page);
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "QRIS", exact: true }).click();
  await expect(page.getByAltText("Kode QRIS gerai")).toBeVisible();
  await expect(page.getByText("Minta pelanggan memindai kode QRIS dan memasukkan nominal Rp8.000.")).toBeVisible();
  await expect(page.getByText("Periksa dana masuk di HP atau aplikasi bank, pastikan nominalnya sama, lalu tekan tombol di bawah.")).toBeVisible();
  await page.getByRole("button", { name: "Dana QRIS telah diterima" }).click();
  await page.getByRole("button", { name: "Transaksi baru" }).click();
  await expect.poll(async () => (await lastPayments())[0], { timeout: 30_000 }).toMatchObject({ method: "qris", confirmed_by_name: "Dimas Pratama", provider_ref: null });

  // Offline: gambar dari cache perangkat, tombol tetap aktif, transaksi tersimpan lokal.
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await context.setOffline(true);
  await page.getByRole("button", { name: "QRIS", exact: true }).click();
  await expect(page.getByText("Perangkat sedang offline. Transaksi tersimpan dan disinkronkan saat koneksi tersedia.")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.getByAltText("Kode QRIS gerai").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  const confirm = page.getByRole("button", { name: "Dana QRIS telah diterima" });
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByText("Tersimpan di perangkat. Akan disinkronkan saat koneksi tersedia.")).toBeVisible();
  await page.getByRole("button", { name: "Transaksi baru" }).click();
  await context.setOffline(false);
  await expect.poll(async () => (await lastPayments())[0]?.confirmed_by_name, { timeout: 30_000 }).toBe("Dimas Pratama");
});

test("shift lengkap: ringkasan kas, kas masuk dan keluar, tutup shift dengan selisih, catatan di layar masuk", async ({ page }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Terima tunai" }).click();
  await page.getByRole("button", { name: "Transaksi baru" }).click();
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await page.getByLabel("Nama pengirim atau nomor referensi").fill("Bu Maya");
  await page.getByRole("button", { name: "Dana transfer telah diterima" }).click();
  await page.getByRole("button", { name: "Transaksi baru" }).click();

  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Shift" }).click();
  const row = (label: string) => page.locator("div.flex.justify-between", { hasText: label }).first();
  await expect(row("Modal awal")).toContainText("Rp200.000");
  await expect(row("Penjualan tunai")).toContainText("Rp8.000");
  await expect(page.getByText("Belum ada pencatatan kas masuk atau keluar.")).toBeVisible();
  await page.getByRole("button", { name: "Kas masuk", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Isi jumlah rupiah terlebih dahulu.");
  await page.getByLabel("Jumlah rupiah").fill("50000");
  await page.getByLabel("Keterangan").fill("Tambah receh");
  await page.getByRole("button", { name: "Kas masuk", exact: true }).click();
  await expect(page.getByText("+Rp50.000", { exact: true })).toBeVisible();
  await page.getByLabel("Jumlah rupiah").fill("20000");
  await page.getByRole("button", { name: "Kas keluar", exact: true }).click();
  await expect(page.getByText("-Rp20.000").first()).toBeVisible();
  await expect(page.getByText("Tambah receh")).toBeVisible();
  await expect(page.getByText("Rp238.000").first()).toBeVisible(); // 200.000 + 8.000 + 50.000 − 20.000
  await expect(page.getByText("Transfer").first()).toBeVisible();
  await expect(page.getByText("1 transaksi")).toBeVisible();

  const close = page.getByRole("button", { name: "Tutup shift dan kirim laporan" });
  await expect(close).toBeDisabled();
  await page.getByLabel("Kas fisik (Rp)").or(page.getByPlaceholder("Kas fisik (Rp)")).fill("230000");
  await expect(page.getByText("Selisih kurang Rp8.000 dari saldo seharusnya")).toBeVisible();
  await page.getByPlaceholder("Kas fisik (Rp)").fill("238000");
  await expect(page.getByText("Sesuai. Tidak ada selisih kas.")).toBeVisible();
  await page.getByPlaceholder("Kas fisik (Rp)").fill("240000");
  await expect(page.getByText("Selisih lebih Rp2.000 dari saldo seharusnya")).toBeVisible();
  await page.getByPlaceholder("Kas fisik (Rp)").fill("230000");
  await close.click();
  await expect(page.getByText("Shift Dimas Pratama ditutup. Selisih kurang Rp8.000 dari saldo seharusnya. Laporan telah dikirim ke pemilik.")).toBeVisible();

  // server menyimpan hitungan yang sama
  await expect
    .poll(async () => ((await (await fetch(`${API}/__dev/stats`)).json()) as { lastClosed: { expected_cash: number; counted_cash: number } | null }).lastClosed, { timeout: 30_000 })
    .toEqual({ expected_cash: 238000, counted_cash: 230000 });

  // pemilik melihat daftar shift
  await login(page, "Hendra Wijaya", "9999");
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Shift" }).click();
  await expect(page.getByText("Daftar shift hari ini")).toBeVisible();
  await expect(page.getByText("Kurang Rp8.000")).toBeVisible();
  await expect(page.getByText("Ditutup")).toBeVisible();
});

test("riwayat: baris terbaru di atas, filter, struk dengan harga saat transaksi, kasir hanya miliknya", async ({ page }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Terima tunai" }).click();
  await page.getByRole("button", { name: "Transaksi baru" }).click();
  await toPay(page, /Air Mineral/, "Rp5.000");
  await page.getByRole("button", { name: "Debit", exact: true }).click();
  await page.getByLabel("Nomor referensi atau 4 digit akhir kartu").fill("4821");
  await page.getByRole("button", { name: "Pembayaran debit disetujui" }).click();
  await page.getByRole("button", { name: "Transaksi baru" }).click();

  const nav = page.getByRole("navigation", { name: "Menu utama" });
  await nav.getByRole("button", { name: "Riwayat" }).click();
  await expect(page.getByText("Transaksi atas nama Dimas Pratama · 2 transaksi ditampilkan")).toBeVisible();
  const rows = page.locator("div.min-h-\\[52px\\]");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("1× Air Mineral");
  await expect(rows.first()).toContainText("Debit");
  await expect(rows.nth(1)).toContainText("1× Es Teh Manis");

  await page.getByRole("button", { name: "Tunai", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByText("· 1 transaksi ditampilkan")).toBeVisible();
  await page.getByRole("button", { name: "Void", exact: true }).click();
  await expect(page.getByText("Tidak ada transaksi untuk filter ini.")).toBeVisible();
  await page.getByRole("button", { name: "Non-tunai" }).click();
  await rows.first().getByRole("button", { name: "Lihat struk" }).click();
  const struk = page.getByRole("dialog", { name: "Struk transaksi" });
  await expect(struk).toContainText("KEDAI PELITA");
  await expect(struk).toContainText("Kasir: Dimas Pratama");
  await expect(struk).toContainText("1 x Rp5.000");
  await expect(struk).toContainText("TOTAL");
  await expect(struk).toContainText("DEBIT");
  await expect(struk).toContainText("Ref: 4821");
  await expect(struk).toContainText("Terima kasih");
  await struk.getByRole("button", { name: "Tutup" }).click();

  // kasir lain tidak melihat transaksi Dimas; pemilik melihat semuanya
  await page.getByRole("button", { name: "Keluar" }).click();
  await login(page, "Rina Lestari", "2222");
  await nav.getByRole("button", { name: "Riwayat" }).click();
  await expect(page.getByText("Transaksi atas nama Rina Lestari · 0 transaksi ditampilkan")).toBeVisible();
  await page.getByRole("button", { name: "Keluar" }).click();
  await login(page, "Hendra Wijaya", "9999");
  await nav.getByRole("button", { name: "Riwayat" }).click();
  await expect(page.getByText(/Seluruh kasir · \d+ transaksi ditampilkan/)).toBeVisible();
  await expect(rows.first()).toContainText("1× Air Mineral");
});

test("cetak struk: label berubah, kegagalan printer tidak menghalangi transaksi, WhatsApp membuka wa.me", async ({ page, context }) => {
  await page.addInitScript(() => {
    (window as unknown as { __LACI_PRINTER__: unknown }).__LACI_PRINTER__ = { fail: false, jobs: [] };
  });
  await page.goto("/");
  await context.route("https://wa.me/**", (r) => r.fulfill({ status: 200, body: "ok" }));
  await openShiftAs(page, "Dimas Pratama", "1111");
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Terima tunai" }).click();
  const dlg = page.getByRole("dialog", { name: "Pembayaran berhasil" });

  // printer gagal: transaksi tetap ada, label tidak berubah
  await page.evaluate(() => ((window as unknown as { __LACI_PRINTER__: { fail: boolean } }).__LACI_PRINTER__.fail = true));
  await dlg.getByRole("button", { name: "Cetak struk" }).click();
  await expect(page.getByRole("status")).toContainText("Struk belum tercetak");
  await expect(dlg.getByRole("button", { name: "Cetak struk" })).toBeVisible();

  // printer pulih: berhasil, label menjadi "Struk dicetak"
  await page.evaluate(() => ((window as unknown as { __LACI_PRINTER__: { fail: boolean } }).__LACI_PRINTER__.fail = false));
  await dlg.getByRole("button", { name: "Cetak struk" }).click();
  await expect(page.getByRole("status")).toHaveText("Struk dikirim ke printer Bluetooth.");
  await expect(dlg.getByRole("button", { name: "Struk dicetak" })).toBeVisible();
  const jobs = await page.evaluate(() => (window as unknown as { __LACI_PRINTER__: { jobs: number[][] } }).__LACI_PRINTER__.jobs);
  expect(jobs).toHaveLength(1);
  expect(Buffer.from(jobs[0]!).toString("latin1")).toContain("KEDAI PELITA");

  const popup = page.waitForEvent("popup");
  await dlg.getByRole("button", { name: "Kirim ke WhatsApp" }).click();
  expect((await popup).url()).toContain("https://wa.me/?text=");
  await expect(page.getByRole("status")).toHaveText("Tautan struk digital disiapkan untuk dikirim.");
  await dlg.getByRole("button", { name: "Transaksi baru" }).click();

  // cetak ulang dari Riwayat
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Riwayat" }).click();
  await page.getByRole("button", { name: "Lihat struk" }).first().click();
  await page.getByRole("dialog", { name: "Struk transaksi" }).getByRole("button", { name: "Cetak struk" }).click();
  await expect(page.getByRole("dialog", { name: "Struk transaksi" }).getByRole("button", { name: "Struk dicetak" })).toBeVisible();
});

async function pressPin(dialog: ReturnType<Page["getByRole"]>, pin: string) {
  for (const d of pin) await dialog.getByRole("button", { name: d, exact: true }).click();
}

test("void: kasir mengajukan dengan alasan dan PIN, pemilik menolak lalu menyetujui; transaksi tidak hilang", async ({ page }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Terima tunai" }).click();
  await page.getByRole("button", { name: "Transaksi baru" }).click();
  const nav = page.getByRole("navigation", { name: "Menu utama" });
  await nav.getByRole("button", { name: "Riwayat" }).click();
  const row = page.locator("div.min-h-\\[52px\\]").first();

  const ajukan = async (reasonButton: string) => {
    await row.getByRole("button", { name: "Void transaksi" }).click();
    const dlg = page.getByRole("dialog", { name: "Void transaksi" });
    await expect(dlg).toContainText("Nilai transaksi Rp8.000. Transaksi tidak dihapus; statusnya menjadi Void dan tercatat di log audit.");
    // alasan wajib
    await pressPin(dlg, "1111");
    await dlg.getByRole("button", { name: "Enter" }).click();
    await expect(dlg).toContainText("Pilih atau tulis alasan terlebih dahulu.");
    // PIN salah
    await dlg.getByRole("button", { name: reasonButton }).click();
    await dlg.getByRole("button", { name: "Kosongkan" }).click();
    await pressPin(dlg, "0000");
    await dlg.getByRole("button", { name: "Enter" }).click();
    await expect(dlg).toContainText("PIN tidak sesuai. Silakan coba kembali.");
    // PIN benar
    await pressPin(dlg, "1111");
    await dlg.getByRole("button", { name: "Enter" }).click();
    const sent = page.getByRole("dialog", { name: "Permintaan terkirim" });
    await expect(sent).toContainText("Permintaan telah dikirim");
    await sent.getByRole("button", { name: "Mengerti" }).click();
  };
  await ajukan("Salah input");
  await expect(row).toContainText("Void menunggu persetujuan · Alasan: Salah input");
  await expect(row.getByRole("button", { name: "Void transaksi" })).toBeDisabled();
  await page.getByRole("button", { name: "Void", exact: true }).click();
  await expect(row).toBeVisible();
  await page.getByRole("button", { name: "Keluar" }).click();

  // pemilik menolak
  await login(page, "Hendra Wijaya", "9999");
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Riwayat" }).click();
  const orow = page.locator("div.min-h-\\[52px\\]").first();
  await expect(orow.getByRole("button", { name: "Void transaksi" })).toHaveCount(0);
  await orow.getByRole("button", { name: "Tolak" }).click();
  await expect(page.getByRole("status")).toContainText("ditolak.");
  await expect(orow.getByRole("button", { name: "Setujui" })).toHaveCount(0);
  await page.getByRole("button", { name: "Keluar" }).click();

  // kasir mengajukan lagi, pemilik menyetujui
  await login(page, "Dimas Pratama", "1111");
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Riwayat" }).click();
  await ajukan("Retur barang");
  await page.getByRole("button", { name: "Keluar" }).click();
  await login(page, "Hendra Wijaya", "9999");
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Riwayat" }).click();
  await page.locator("div.min-h-\\[52px\\]").first().getByRole("button", { name: "Setujui" }).click();
  await expect(page.getByRole("status")).toContainText("disetujui.");
  await page.getByRole("button", { name: "Void", exact: true }).click();
  const vrow = page.locator("div.min-h-\\[52px\\]").first();
  await expect(vrow).toContainText("Void disetujui");
  await page.getByRole("button", { name: "Tunai", exact: true }).click();
  await expect(page.getByText("Tidak ada transaksi untuk filter ini.")).toBeVisible();

  // server: transaksi tetap ada (tidak pernah dihapus)
  await expect.poll(async () => (await stats()).transactions).toBeGreaterThan(0);
});

test("audit: pemilik melihat log hari ini, terbaru di atas, dan kasir tidak punya menu Audit", async ({ page }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await expect(page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Audit" })).toHaveCount(0);
  await page.getByRole("button", { name: "Keluar" }).click();
  await login(page, "Hendra Wijaya", "9999");
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Audit" }).click();
  await expect(page.getByText("Login, shift, kas, perubahan menu, pengguna, dan pengaturan gerai, serta pembatalan transaksi tercatat permanen dan tidak dapat diubah.")).toBeVisible();
  const lines = page.locator("div.grid-cols-\\[64px_160px_minmax\\(0\\,1fr\\)\\]");
  await expect(lines.first()).toContainText("Hendra Wijaya");
  await expect(lines.first()).toContainText("Login berhasil");
  await expect(page.getByText("Shift dibuka dengan modal awal Rp200.000")).toBeVisible();
  await expect(page.getByText("Logout").first()).toBeVisible();
});

test("ringkasan pemilik: angka hari ini, void tidak dihitung", async ({ page }) => {
  await openShiftAs(page, "Dimas Pratama", "1111");
  await toPay(page, /Es Teh Manis/, "Rp8.000");
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Terima tunai" }).click();
  await page.getByRole("button", { name: "Transaksi baru" }).click();
  await toPay(page, /Air Mineral/, "Rp5.000");
  await page.getByRole("button", { name: "Debit", exact: true }).click();
  await page.getByLabel("Nomor referensi atau 4 digit akhir kartu").fill("4821");
  await page.getByRole("button", { name: "Pembayaran debit disetujui" }).click();
  await page.getByRole("button", { name: "Transaksi baru" }).click();
  await page.getByRole("button", { name: "Keluar" }).click();
  await login(page, "Hendra Wijaya", "9999");
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Ringkasan" }).click();
  const kpi = (label: string) => page.getByText(label, { exact: true }).locator("xpath=following-sibling::div");
  await expect(kpi("Omzet hari ini")).toHaveText("Rp13.000");
  await expect(kpi("Jumlah transaksi")).toHaveText("2");
  await expect(kpi("Rata-rata per transaksi")).toHaveText("Rp6.500");
  await expect(page.getByText("Laba kotor")).toHaveCount(0);
  await expect(page.getByText("1 terjual")).toHaveCount(2);
  const bulanan = page.getByLabel("Omzet bulanan");
  await expect(bulanan).toContainText("dalam juta rupiah");
  await expect(bulanan.getByTestId("month-bar")).toHaveCount(12);
  await expect(bulanan.getByText(/Bulan berjalan: Rp[\d.]+/)).toBeVisible();
});
