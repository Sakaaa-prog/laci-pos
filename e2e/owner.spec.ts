import { expect, test } from "@playwright/test";
import { activateDevice, login } from "./helpers";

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
  // tanpa jaringan, laporan terakhir tetap tampil setelah muat ulang
  await page.context().setOffline(true);
  await page.reload();
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("Ringkasan bisnis")).toBeVisible();
  await expect(page.getByText("Omzet hari ini")).toBeVisible();
});
