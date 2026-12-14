import { expect, test, type Page } from "@playwright/test";
import { activateDevice, login } from "./helpers";

test.beforeEach(async ({ page }) => {
  await activateDevice(page);
  await page.goto("/");
});

const nav = (page: Page) => page.getByRole("navigation", { name: "Menu utama" });
const openSettings = async (page: Page) => {
  await login(page, "Hendra Wijaya", "9999");
  await nav(page).getByRole("button", { name: "Pengaturan" }).click();
  await expect(page.getByText("Pengaturan gerai", { exact: true })).toBeVisible();
};
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const save = (page: Page) => page.getByRole("button", { name: "Simpan pengaturan" });

test("Pengaturan hanya untuk pemilik: kasir tidak melihat menunya", async ({ page }) => {
  await login(page, "Dimas Pratama", "1111");
  await expect(nav(page).getByRole("button", { name: "Pengaturan" })).toHaveCount(0);
});

test("ubah identitas gerai: tombol aktif hanya saat ada perubahan, validasi, batalkan, simpan, header dan layar masuk ikut berubah, audit tercatat", async ({ page }) => {
  await openSettings(page);
  await expect(save(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Batalkan perubahan" })).toBeDisabled();
  await expect(page.getByLabel("Nama gerai")).toHaveValue("Kedai Pelita");

  await page.getByLabel("Nama gerai").fill("Kopi Laci");
  await expect(save(page)).toBeEnabled();
  await page.getByRole("button", { name: "Batalkan perubahan" }).click();
  await expect(page.getByLabel("Nama gerai")).toHaveValue("Kedai Pelita");
  await expect(save(page)).toBeDisabled();

  await page.getByLabel("Nama gerai").fill("   ");
  await save(page).click();
  await expect(page.getByText("Isi nama gerai.", { exact: true })).toBeVisible();
  await page.getByLabel("Nama gerai").fill("Kopi Laci");
  await page.getByLabel("Bank").fill("BCA");
  await save(page).click();
  await expect(page.getByText("Nomor rekening hanya angka, 5 sampai 20 digit.", { exact: true })).toBeVisible();
  await page.getByLabel("Nomor rekening").fill("12ab34567890");
  await expect(page.getByLabel("Nomor rekening")).toHaveValue("1234567890");
  await save(page).click();
  await expect(page.getByText("Isi nama pemilik rekening.", { exact: true })).toBeVisible();
  await page.getByLabel("Atas nama").fill("Kopi Laci");
  await page.getByLabel("Alamat").fill("Jl. Mawar 1");
  await page.getByRole("button", { name: "80 mm" }).click();
  await save(page).click();
  await expect(page.getByText("Pengaturan disimpan.", { exact: true })).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Kopi Laci", level: 1 })).toBeVisible();

  await nav(page).getByRole("button", { name: "Audit" }).click();
  const first = page.locator("div.grid", { hasText: "Pengaturan gerai diubah" }).first();
  await expect(first).toContainText("nama gerai Kedai Pelita menjadi Kopi Laci");
  await expect(first).toContainText("rekening transfer diubah (BCA ••••7890)");
  await expect(first).not.toContainText("1234567890");

  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page.getByRole("heading", { name: "Masuk ke Kopi Laci" })).toBeVisible();
});

test("QRIS: jenis dan ukuran diperiksa, unggah, hapus; offline tidak bisa menyimpan", async ({ page, context }) => {
  await openSettings(page);
  await expect(page.getByText("QRIS belum diatur", { exact: true })).toBeVisible();
  await page.locator("#qrisfile").setInputFiles({ name: "x.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
  await expect(page.getByText("Foto harus berformat JPG atau PNG.", { exact: true })).toBeVisible();
  await page.locator("#qrisfile").setInputFiles({ name: "besar.png", mimeType: "image/png", buffer: Buffer.alloc(2 * 1024 * 1024 + 1) });
  await expect(page.getByText("Ukuran foto maksimal 2 MB.", { exact: true })).toBeVisible();

  await page.locator("#qrisfile").setInputFiles({ name: "qris.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByAltText("Kode QRIS gerai")).toBeVisible();
  await expect(save(page)).toBeEnabled();
  await context.setOffline(true);
  await save(page).click();
  await expect(page.getByText("Pengaturan belum tersimpan. Pastikan perangkat online, lalu coba lagi.", { exact: true })).toBeVisible();
  await context.setOffline(false);
  await save(page).click();
  await expect(page.getByText("Pengaturan disimpan.", { exact: true })).toBeVisible();
  await expect(page.getByAltText("Kode QRIS gerai")).toHaveAttribute("src", /\/media\//);

  await page.getByRole("button", { name: "Hapus", exact: true }).click();
  await expect(page.getByText("QRIS belum diatur", { exact: true })).toBeVisible();
  await save(page).click();
  await expect(page.getByText("Pengaturan disimpan.", { exact: true })).toBeVisible();
  await nav(page).getByRole("button", { name: "Audit" }).click();
  await expect(page.locator("div.grid", { hasText: "QRIS dihapus" }).first()).toBeVisible();
});
