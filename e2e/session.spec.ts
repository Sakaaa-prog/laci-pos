import { expect, test } from "@playwright/test";
import { activateDevice, login } from "./helpers";

test("kasir: sesi bertahan saat lebar layar berubah dan saat muat ulang selama shift berjalan; keluar manual mengakhiri", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 780 });
  await activateDevice(page);
  await page.goto("/");
  await login(page, "Dimas Pratama", "1111");
  await page.getByRole("button", { name: "Buka shift" }).click();
  await expect(page.getByText(/Kasir: Dimas Pratama · Shift Pagi/)).toBeVisible();

  // lebar berubah tanpa muat ulang (rotasi, jendela diubah): tetap masuk
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText("Gunakan tablet atau layar yang lebih lebar untuk kasir.")).toBeVisible();
  await page.setViewportSize({ width: 1180, height: 780 });
  await expect(page.getByText(/Kasir: Dimas Pratama · Shift Pagi/)).toBeVisible();

  // muat ulang (mis. mode desktop/mobile di Chrome memuat ulang halaman): tetap masuk, di layar yang sama
  await page.getByRole("button", { name: "Riwayat" }).click();
  await page.reload();
  await expect(page.getByText(/Kasir: Dimas Pratama · Shift Pagi/)).toBeVisible();
  await expect(page.getByRole("navigation")).toBeVisible();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Riwayat" })).toHaveAttribute("aria-current", "page");

  // keluar manual: muat ulang kembali ke layar masuk
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();
});

test("kasir tanpa shift berjalan tidak dipulihkan setelah muat ulang", async ({ page }) => {
  await activateDevice(page);
  await page.goto("/");
  await login(page, "Dimas Pratama", "1111");
  await expect(page.getByText("Hitung kas awal di laci sebelum membuka shift.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();
});

test("pemilik: perubahan lebar layar tanpa muat ulang tidak mengeluarkan; muat ulang meminta PIN lagi (disengaja)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await activateDevice(page, "owner");
  await page.goto("/");
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("Ringkasan bisnis")).toBeVisible();
  await page.setViewportSize({ width: 1180, height: 780 });
  await expect(page.getByText("Masuk ke Kedai Pelita")).toHaveCount(0);
  await expect(page.getByRole("navigation")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByText("Ringkasan bisnis")).toBeVisible();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible(); // token bukti PIN tidak disimpan
});
