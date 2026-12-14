import { expect, test } from "@playwright/test";
import { activateDevice, enterPin, login, waitForServiceWorker } from "./helpers";

test.beforeEach(async ({ page }) => {
  await activateDevice(page);
  await page.goto("/");
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();
});

test("layar masuk menampilkan kartu pengguna dengan peran, jadwal, dan chip status", async ({ page }) => {
  await expect(page.getByText("Pilih nama Anda, lalu masukkan PIN 4 digit.")).toBeVisible();
  const dimas = page.getByRole("button", { name: /Dimas Pratama/ });
  await expect(dimas).toContainText("Kasir · Pagi 07:00–15:00");
  await expect(page.getByRole("button", { name: /Hendra Wijaya/ })).toContainText("Pemilik · Akses penuh");
  await expect(page.getByRole("button", { name: /Hendra Wijaya/ })).toContainText("Pemilik");
  await expect(dimas).toContainText(/Jadwal sekarang|Di luar jadwal/);
  await expect(page.getByText("Pilih nama terlebih dahulu")).toBeVisible();
  await expect(page.getByRole("button", { name: "1", exact: true })).toBeDisabled();
  await dimas.click();
  await expect(page.getByText("PIN untuk Dimas Pratama")).toBeVisible();
});

test("ukuran dan warna sesuai desain", async ({ page }) => {
  const box = async (loc: ReturnType<typeof page.locator>) => (await loc.boundingBox())!;
  await page.getByRole("button", { name: /Dimas Pratama/ }).click();
  const card = await box(page.getByRole("button", { name: /Dimas Pratama/ }));
  expect(card.height).toBeGreaterThanOrEqual(68);
  const key = await box(page.getByRole("button", { name: "5", exact: true }));
  expect([key.width, key.height]).toEqual([76, 56]);
  const panel = await box(page.getByText("Masuk ke Kedai Pelita").locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]"));
  expect(panel.width).toBe(760);
  const selected = await page.getByRole("button", { name: /Dimas Pratama/ }).evaluate((e) => getComputedStyle(e).borderColor);
  expect(selected).toBe("rgb(11, 110, 79)"); // #0B6E4F
});

test("PIN benar membuka kerangka kasir: navigasi, bilah atas, toast sambutan", async ({ page }) => {
  await login(page, "Dimas Pratama", "1111");
  await expect(page.getByRole("status")).toHaveText("Selamat bertugas, Dimas.");
  const nav = page.getByRole("navigation", { name: "Menu utama" });
  await expect(nav.getByRole("button")).toHaveText(["Jual", "Riwayat", "Shift"]);
  await expect(page.getByText("Kasir: Dimas Pratama · Shift belum dibuka")).toBeVisible();
  await expect(page.getByText("Kedai Pelita", { exact: true })).toBeVisible();
  await expect(page.getByText(/^(Min|Sen|Sel|Rab|Kam|Jum|Sab) \d{1,2} (Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des) \d{4} · \d{2}:\d{2}$/)).toBeVisible();
  await expect(page.getByText("Online", { exact: true })).toBeVisible();
  const navBox = (await nav.boundingBox())!;
  expect(navBox.width).toBe(88);
  expect((await nav.getByRole("button", { name: "Shift" }).boundingBox())!.width).toBe(72);
  expect((await page.locator("header").boundingBox())!.height).toBe(64);
  await expect(nav.getByRole("button", { name: "Shift" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();
});

test("PIN salah menampilkan teks desain; Hapus dan Kosongkan bekerja", async ({ page }) => {
  await login(page, "Dimas Pratama", "0000");
  await expect(page.getByText("PIN tidak sesuai. Silakan coba kembali.")).toBeVisible();
  await enterPin(page, "12");
  await page.getByRole("button", { name: "Hapus" }).click();
  await expect(page.getByLabel("1 dari 4 digit")).toBeVisible();
  await page.getByRole("button", { name: "Kosongkan" }).click();
  await expect(page.getByLabel("0 dari 4 digit")).toBeVisible();
});

test("lima kali salah mengunci 5 menit", async ({ page }) => {
  await page.getByRole("button", { name: /Rina Lestari/ }).click();
  for (let i = 0; i < 4; i++) {
    await enterPin(page, "0000");
    await expect(page.getByText("PIN tidak sesuai. Silakan coba kembali.")).toBeVisible(); // tunggu verifikasi sebelum percobaan berikutnya
    await page.getByRole("button", { name: "Kosongkan", exact: true }).click(); // hapus galat agar percobaan berikut menunggu galat baru
    await expect(page.getByText("PIN tidak sesuai. Silakan coba kembali.")).toHaveCount(0);
  }
  await enterPin(page, "0000");
  const lockText = page.getByText(/^Terlalu banyak percobaan\. Coba lagi dalam 0[0-5]:\d\d\.$/);
  await expect(lockText).toBeVisible(); // hitung mundur
  for (const k of ["1", "5", "Hapus", "Kosongkan"]) await expect(page.getByRole("button", { name: k, exact: true })).toBeDisabled(); // tombol redup
  await page.getByRole("button", { name: "2", exact: true }).click({ force: true });
  await expect(page.getByLabel("0 dari 4 digit")).toBeVisible();
  await expect(lockText).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("pemilik melihat Riwayat, Shift, Ringkasan, Menu, Pengguna, Pengaturan, Audit tanpa Jual", async ({ page }) => {
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByRole("navigation", { name: "Menu utama" }).getByRole("button")).toHaveText(["Riwayat", "Shift", "Ringkasan", "Menu", "Pengguna", "Pengaturan", "Audit"]);
  await expect(page.getByText("Pemilik: Hendra Wijaya")).toBeVisible();
});

test("login tetap berjalan offline", async ({ page, context }) => {
  await waitForServiceWorker(page);
  await context.setOffline(true);
  await page.reload(); // shell dilayani service worker
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();
  await login(page, "Rina Lestari", "2222");
  await expect(page.getByRole("navigation", { name: "Menu utama" })).toBeVisible();
  // Indikator Offline yang andal (navigator.onLine tidak cukup) dibangun dan diuji pada irisan 4.
});

test("kasir di layar sempit hanya melihat kalimat pemberitahuan", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await login(page, "Dimas Pratama", "1111");
  await expect(page.getByText("Gunakan tablet atau layar yang lebih lebar untuk kasir.")).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
});
