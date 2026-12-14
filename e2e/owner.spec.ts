import { expect, test } from "@playwright/test";
import { activateDevice, API, enterPin, login, seedVoids } from "./helpers";

test.use({ viewport: { width: 390, height: 844 } });

test("HP pemilik: ringkasan bisnis lintas gerai, Hari ini / 7 hari, gerai dapat dibuka", async ({ page }) => {
  await activateDevice(page, "owner");
  await page.goto("/");
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("Ringkasan bisnis")).toBeVisible();
  await expect(page.getByText(/^Semua gerai · \w{3} \d{1,2} \w{3} \d{4}$/)).toBeVisible();
  await expect(page.getByText("Omzet hari ini")).toBeVisible();
  await expect(page.getByText(/transaksi di 1 gerai/)).toBeVisible();
  const gerai = page.getByRole("button", { name: /Kedai Pelita/ });
  await expect(gerai).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/Terlaris: /)).toBeVisible();
  await gerai.click();
  await expect(gerai).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "7 hari" }).click();
  await expect(page.getByText("Omzet 7 hari terakhir")).toBeVisible();
  await expect(page.getByText("Perlu tindak lanjut")).toBeVisible();
  // Masuk sebagai pemilik memerlukan server: tanpa jaringan (dan setelah muat ulang token di memori hilang) tidak bisa masuk.
  await page.context().setOffline(true);
  await page.reload();
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("Masuk sebagai pemilik memerlukan koneksi internet.")).toBeVisible();
  await expect(page.getByText("Ringkasan bisnis")).toHaveCount(0);
  // kembali online: PIN yang sama diverifikasi server dan ringkasan tampil lagi
  await page.context().setOffline(false);
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("Ringkasan bisnis")).toBeVisible();
});

test("PIN pemilik salah ditolak server dengan teks desain", async ({ page }) => {
  await activateDevice(page, "owner");
  await page.goto("/");
  await login(page, "Hendra Wijaya", "0000");
  await expect(page.getByText("PIN tidak sesuai. Silakan coba kembali.")).toBeVisible();
  await expect(page.getByText("Ringkasan bisnis")).toHaveCount(0);
});

const LONG = "Pelanggan membatalkan pesanan dan pindah ke meja lain karena menunggu terlalu lama sehingga makanan tidak jadi diambil";

test("HP pemilik: kartu void, Setujui dan Tolak lewat lembar PIN, status keputusan, lencana, tanpa teks terpotong", async ({ page }) => {
  await seedVoids([
    { items: [{ name: "Teh Tarik", price: 15000, qty: 1 }], reason: "Salah input" },
    { items: [{ name: "Nasi Goreng Spesial Ayam", price: 28000, qty: 2 }, { name: "Es Teh Manis", price: 8000, qty: 1 }, { name: "Kentang Goreng Keju", price: 18000, qty: 1 }, { name: "Air Mineral", price: 5000, qty: 2 }], reason: LONG },
  ]);
  await activateDevice(page, "owner");
  await page.goto("/");
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("Void menunggu persetujuan")).toBeVisible();
  await expect(page.getByRole("status", { name: "Online" })).toBeVisible();
  await expect(page.getByText("#1 · Kedai Pelita")).toBeVisible();
  await expect(page.getByText(/^\d\d:\d\d · Kasir .+ · Tunai$/)).toHaveCount(2);
  await expect(page.getByText("2× Air Mineral, 1× Es Teh Manis, 1× Kentang Goreng Keju, 2× Nasi Goreng Spesial Ayam")).toBeVisible();
  await expect(page.getByText(LONG)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); // teks panjang turun baris, tidak melebar
  const badge = page.locator("span.num", { hasText: /^\d+$/ }).first();
  await expect(badge).toHaveText("2");

  // Setujui #1: PIN salah dulu (sisa percobaan dari server), lalu benar
  await page.getByRole("button", { name: "Setujui" }).first().click();
  const sheet = page.getByRole("dialog", { name: "PIN pemilik" });
  await expect(sheet.getByText("Masukkan PIN pemilik")).toBeVisible();
  await expect(sheet.getByText("Setujui void #1 (Rp15.000) di Kedai Pelita.")).toBeVisible();
  await enterPin(page, "0000");
  await expect(sheet.getByText("PIN salah. Sisa percobaan 4.")).toBeVisible();
  await enterPin(page, "9999");
  await expect(page.getByText("Void #1 disetujui.")).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText("#1 · Kedai Pelita")).toHaveCount(0); // void disetujui hilang dari Beranda
  await expect(badge).toHaveText("1");

  // Tolak #2
  await page.getByRole("button", { name: "Tolak", exact: true }).click();
  await expect(sheet.getByText(/^Tolak void #2 \(Rp\d+\.\d+\) di Kedai Pelita\.$/)).toBeVisible();
  await enterPin(page, "9999");
  await expect(page.getByText("Permintaan void #2 ditolak. Transaksi tetap aktif.")).toBeVisible();
  await expect(page.getByText(/^Ditolak · \d\d:\d\d · transaksi tetap aktif$/)).toBeVisible();
  await expect(badge).toHaveText("0");

  // keputusan tersimpan di server: muat ulang dan masuk lagi, yang disetujui tidak muncul, yang ditolak tetap berstatus
  await page.reload();
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("#1 · Kedai Pelita")).toHaveCount(0);
  await expect(page.getByText(/^Ditolak · \d\d:\d\d · transaksi tetap aktif$/)).toBeVisible();
});

test("HP pemilik: offline, Setujui/Tolak menampilkan toast dan lembar PIN tidak terbuka", async ({ page }) => {
  await seedVoids([{ items: [{ name: "Teh Tarik", price: 15000, qty: 1 }], reason: "Salah input" }]);
  await activateDevice(page, "owner");
  await page.goto("/");
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("#1 · Kedai Pelita")).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByRole("status", { name: "Offline" })).toBeVisible();
  await page.getByRole("button", { name: "Setujui" }).click();
  await expect(page.getByText("Masuk sebagai pemilik memerlukan koneksi internet.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "PIN pemilik" })).toHaveCount(0);
  await page.getByRole("button", { name: "Tolak", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "PIN pemilik" })).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(page.getByRole("status", { name: "Online" })).toBeVisible({ timeout: 15000 });
});

test("HP pemilik: lima PIN salah mengunci lembar PIN dengan hitung mundur dari server, tombol nonaktif", async ({ page }) => {
  await seedVoids([{ items: [{ name: "Teh Tarik", price: 15000, qty: 1 }], reason: "Salah input" }]);
  await activateDevice(page, "owner");
  await page.goto("/");
  await login(page, "Hendra Wijaya", "9999");
  await page.getByRole("button", { name: "Setujui" }).click();
  const sheet = page.getByRole("dialog", { name: "PIN pemilik" });
  try {
    for (let i = 0; i < 4; i++) {
      await enterPin(page, "0000");
      await expect(sheet.getByText(`PIN salah. Sisa percobaan ${4 - i}.`)).toBeVisible(); // tunggu jawaban server sebelum percobaan berikutnya
    }
    await enterPin(page, "0000");
    const lock = sheet.getByText(/^Terlalu banyak percobaan\. Coba lagi dalam (04:5\d|05:00)\.$/);
    await expect(lock).toBeVisible(); // sisa kunci dari server (5 menit)
    for (const k of ["1", "5", "Hapus", "Kosongkan"]) await expect(sheet.getByRole("button", { name: k, exact: true })).toBeDisabled();
    await sheet.getByRole("button", { name: "2", exact: true }).click({ force: true });
    await expect(sheet.getByLabel("0 dari 4 digit")).toBeVisible();
    const first = await lock.textContent();
    await expect(lock).not.toHaveText(first!, { timeout: 4000 }); // turun tiap detik
  } finally {
    await fetch(`${API}/__dev/unlock`, { method: "POST" });
  }
});

test("HP pemilik: void baru muncul segera saat koneksi pulih tanpa menunggu polling 60 detik", async ({ page }) => {
  await seedVoids([]);
  await activateDevice(page, "owner");
  await page.goto("/");
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("Tidak ada permintaan void.")).toBeVisible();
  await seedVoids([{ items: [{ name: "Teh Tarik", price: 15000, qty: 1 }], reason: "Salah input" }]);
  await page.evaluate(() => window.dispatchEvent(new Event("online"))); // koneksi pulih / aplikasi dibuka lagi
  await expect(page.getByText("#1 · Kedai Pelita")).toBeVisible({ timeout: 5000 });
});

test.describe("perangkat pemilik landscape (HP diputar / jendela lebar)", () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test("Beranda jadi menu pertama dengan laporan dan void; menu lain memakai data hasil tarikan", async ({ page }) => {
    await seedVoids([{ items: [{ name: "Teh Tarik", price: 15000, qty: 1 }], reason: "Salah input" }]);
    await activateDevice(page, "owner");
    await page.goto("/");
    await login(page, "Hendra Wijaya", "9999");
    const nav = page.getByRole("navigation", { name: "Menu utama" });
    await expect(nav.getByRole("button", { name: "Beranda" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Void menunggu persetujuan")).toBeVisible();
    await expect(page.getByText("Omzet hari ini")).toBeVisible();
    for (const n of ["Riwayat", "Ringkasan", "Menu", "Pengguna", "Pengaturan", "Audit"]) await expect(nav.getByRole("button", { name: n })).toBeVisible();
    await nav.getByRole("button", { name: "Riwayat" }).click();
    await expect(page.getByText("Riwayat transaksi")).toBeVisible();
    await nav.getByRole("button", { name: "Beranda" }).click();
    await expect(page.getByText("Void menunggu persetujuan")).toBeVisible();
  });
});
