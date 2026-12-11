import { expect, test } from "@playwright/test";
import { activateDevice, login, waitForServiceWorker } from "./helpers";

/**
 * Layar pemilik dimuat malas (potongan kode terpisah). Semuanya di-precache service worker, jadi setelah masuk (online)
 * dan jaringan putus, membuka layar yang potongannya belum pernah dimuat tetap berhasil.
 */
test("potongan kode layar pemilik yang belum dimuat tetap terbuka saat offline (dari precache)", async ({ page }) => {
  await activateDevice(page);
  await page.goto("/");
  await waitForServiceWorker(page);
  await login(page, "Hendra Wijaya", "9999"); // mendarat di Ringkasan; potongan Audit, Menu, Pengguna belum dimuat
  await expect(page.getByText("Omzet per jam")).toBeVisible();
  const loaded = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).filter((n) => /assets\/(Audit|Menu|Users)Screen/.test(n)));
  expect(loaded).toEqual([]);

  await page.context().setOffline(true);
  const nav = page.getByRole("navigation", { name: "Menu utama" });
  await nav.getByRole("button", { name: "Audit" }).click();
  await expect(page.getByText("Log audit", { exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "Pengguna" }).click();
  await expect(page.getByText("Kelola pengguna", { exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByText("Kelola menu", { exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "Ringkasan" }).click();
  await expect(page.getByText("Omzet per jam")).toBeVisible();
  await page.context().setOffline(false);
});

test("aplikasi terbuka dari nol tanpa jaringan setelah dimuat sekali (precache memuat semua potongan)", async ({ page }) => {
  await activateDevice(page);
  await page.goto("/");
  await waitForServiceWorker(page);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();
  await login(page, "Dimas Pratama", "1111"); // kasir masuk offline
  await expect(page.getByRole("navigation", { name: "Menu utama" })).toBeVisible();
  await page.context().setOffline(false);
});
