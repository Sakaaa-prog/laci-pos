import { expect, test } from "@playwright/test";
import { activateDevice, login, seedVoids } from "./helpers";

test("toast panjang di layar HP (390 px) memakai lebar layar: tidak diperas jadi setengah lebar atau terpotong", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedVoids([{ items: [{ name: "Teh Tarik", price: 15000, qty: 1 }], reason: "Salah input" }]);
  await activateDevice(page, "owner");
  await page.goto("/");
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("#1 · Kedai Pelita")).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByRole("status", { name: "Offline" })).toBeVisible();
  await page.getByRole("button", { name: "Setujui" }).click();
  const toast = page.getByRole("status").filter({ hasText: "Masuk sebagai pemilik memerlukan koneksi internet." });
  await expect(toast).toBeVisible();
  const b = (await toast.boundingBox())!;
  expect(b.width).toBeGreaterThan(390 * 0.7); // bukan diperas ke setengah lebar layar
  expect(b.height).toBeLessThanOrEqual(80); // paling banyak dua baris
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(390);
  await page.context().setOffline(false);
});
