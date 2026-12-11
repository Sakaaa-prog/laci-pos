import { expect, test } from "@playwright/test";
import { activateDevice, login } from "./helpers";

// PNG 1x1 valid
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test.beforeEach(async ({ page }) => {
  await activateDevice(page);
  await page.goto("/");
});

test("pemilik kelola menu: tambah berfoto, ubah harga, audit, tampil di Jual, nonaktifkan; kasir tidak punya menu Menu", async ({ page }) => {
  await login(page, "Dimas Pratama", "1111");
  await expect(page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Menu", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Keluar" }).click();

  await login(page, "Hendra Wijaya", "9999");
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByText("Kelola menu", { exact: true })).toBeVisible();
  await expect(page.getByText("Kopi Susu")).toBeVisible();

  await page.getByRole("button", { name: "Tambah menu" }).click();
  const dlg = page.getByRole("dialog", { name: "Formulir menu" });
  await dlg.getByRole("button", { name: "Simpan menu" }).click();
  await expect(dlg.getByText("Isi nama menu.")).toBeVisible();
  await dlg.getByLabel("Nama menu").fill("Kopi Gula Aren");
  await dlg.getByLabel("Harga jual (Rp)").fill("24000");
  await dlg.locator("#mphoto").setInputFiles({ name: "aren.png", mimeType: "image/png", buffer: PNG });
  await expect(dlg.getByAltText("Foto menu")).toBeVisible();
  await dlg.getByRole("button", { name: "Simpan menu" }).click();
  await expect(page.getByRole("status")).toHaveText("Menu disimpan.");
  const row = page.locator("div.row", { hasText: "Kopi Gula Aren" });
  await expect(row).toContainText("Rp24.000");
  await expect(row.locator("img")).toHaveCount(1);

  await row.getByRole("button", { name: "Ubah menu" }).click();
  await page.getByRole("dialog", { name: "Formulir menu" }).getByLabel("Harga jual (Rp)").fill("26000");
  await page.getByRole("dialog", { name: "Formulir menu" }).getByRole("button", { name: "Simpan menu" }).click();
  await expect(row).toContainText("Rp26.000");

  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Audit" }).click();
  await expect(page.getByText("Menu ditambah: Kopi Gula Aren, Rp24.000, kategori Kopi")).toBeVisible();
  await expect(page.getByText("Menu Kopi Gula Aren diubah: harga Rp24.000 menjadi Rp26.000")).toBeVisible();

  // katalog kasir ikut ter-update lewat snapshot
  await expect.poll(() => page.evaluate(() => new Promise<number>((resolve) => { const o = indexedDB.open("laci"); o.onsuccess = () => { const c = o.result.transaction("products", "readonly").objectStore("products").count(); c.onsuccess = () => resolve(c.result); }; })), { timeout: 20_000 }).toBe(15);

  // nonaktifkan (menjaga data contoh tetap 14 produk untuk uji lain)
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Menu", exact: true }).click();
  await page.locator("div.row", { hasText: "Kopi Gula Aren" }).getByRole("button", { name: "Ubah menu" }).click();
  const d2 = page.getByRole("dialog", { name: "Formulir menu" });
  await d2.getByText("Tampil di layar Jual").locator("xpath=following-sibling::div").getByRole("button", { name: "Tidak" }).click();
  await d2.getByRole("button", { name: "Simpan menu" }).click();
  await expect(page.locator("div.row", { hasText: "Kopi Gula Aren" })).toContainText("Nonaktif");
  await expect.poll(() => page.evaluate(() => new Promise<number>((resolve) => { const o = indexedDB.open("laci"); o.onsuccess = () => { const c = o.result.transaction("products", "readonly").objectStore("products").count(); c.onsuccess = () => resolve(c.result); }; })), { timeout: 20_000 }).toBe(14);
});
