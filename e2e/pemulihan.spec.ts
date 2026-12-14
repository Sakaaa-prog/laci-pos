import { expect, test, type Page } from "@playwright/test";
import { activateDevice, API, enterPin, login } from "./helpers";

test.beforeEach(async ({ page }) => {
  await activateDevice(page);
  await page.goto("/");
});

const nav = (page: Page) => page.getByRole("navigation", { name: "Menu utama" });
const recDlg = (page: Page) => page.getByRole("dialog", { name: "Pulihkan akses pemilik" });

/** Pemilik membuat kode di Pengaturan, menutup dialog kode, dan keluar. Mengembalikan kode. */
async function makeCode(page: Page): Promise<string> {
  await login(page, "Hendra Wijaya", "9999");
  await nav(page).getByRole("button", { name: "Pengaturan" }).click();
  await expect(page.getByText("Belum dibuat", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Buat kode pemulihan", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "Kode pemulihan baru" });
  const code = (await dlg.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/).textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await page.keyboard.press("Escape");
  await expect(dlg).toBeVisible(); // tidak dapat ditutup tanpa "Saya sudah menyimpan kode"
  await dlg.getByRole("button", { name: "Saya sudah menyimpan kode" }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText(/^Dibuat \d{1,2} \w{3} \d{4} · \d{2}:\d{2}$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Buat kode pemulihan baru" })).toBeVisible();
  await page.getByRole("button", { name: "Keluar" }).click();
  return code;
}

test("layar masuk: tautan hanya untuk pemilik, teks khusus untuk kasir", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Lupa PIN pemilik?" })).toHaveCount(0);
  await page.getByRole("button", { name: /Hendra Wijaya/ }).click();
  await expect(page.getByRole("button", { name: "Lupa PIN pemilik?" })).toBeVisible();
  await page.getByRole("button", { name: /Dimas Pratama/ }).click();
  await expect(page.getByRole("button", { name: "Lupa PIN pemilik?" })).toHaveCount(0);
  await expect(page.getByText("Lupa PIN? Minta pemilik mengatur ulang PIN Anda di layar Pengguna.")).toBeVisible();
});

test("tanpa kode dibuat: pesan khusus", async ({ page }) => {
  await page.getByRole("button", { name: /Hendra Wijaya/ }).click();
  await page.getByRole("button", { name: "Lupa PIN pemilik?" }).click();
  await recDlg(page).getByLabel("Kode pemulihan").fill("aaaabbbbcccc");
  await expect(recDlg(page).getByLabel("Kode pemulihan")).toHaveValue("AAAA-BBBB-CCCC");
  await recDlg(page).getByRole("button", { name: "Pulihkan akses" }).click();
  await expect(recDlg(page).getByText("Kode pemulihan belum dibuat. Hubungi penyedia Laci untuk mengatur ulang PIN pemilik.")).toBeVisible();
  await recDlg(page).getByRole("button", { name: "Batal" }).click();
  await expect(recDlg(page)).toHaveCount(0);
});

test("pemulihan: kode salah menghitung sisa, kunci 15 menit, terbuka lagi, sukses mengganti PIN dan kode sekali pakai", async ({ page, context }) => {
  const code = await makeCode(page);
  await page.getByRole("button", { name: /Hendra Wijaya/ }).click();
  await page.getByRole("button", { name: "Lupa PIN pemilik?" }).click();
  const fill = async (c: string, pin = "2468", pin2 = pin) => {
    await recDlg(page).getByLabel("Kode pemulihan").fill(c);
    await recDlg(page).getByLabel("PIN baru").fill(pin);
    await recDlg(page).getByLabel("Ulangi PIN").fill(pin2);
    await recDlg(page).getByRole("button", { name: "Pulihkan akses" }).click();
  };

  // offline
  await context.setOffline(true);
  await fill("AAAA-AAAA-AAAA");
  await expect(recDlg(page).getByText("Pemulihan PIN memerlukan koneksi internet.")).toBeVisible();
  await context.setOffline(false);

  for (const left of [4, 3, 2, 1]) {
    await fill("AAAA-AAAA-AAAA");
    await expect(recDlg(page).getByText(`Kode pemulihan tidak sesuai. Sisa percobaan ${left}.`)).toBeVisible();
  }
  await fill("AAAA-AAAA-AAAA");
  await expect(recDlg(page).getByText(/^Terlalu banyak percobaan\. Coba lagi dalam 1[45]:\d\d\.$/)).toBeVisible();
  await expect(recDlg(page).getByLabel("Kode pemulihan")).toBeDisabled();
  await expect(recDlg(page).getByRole("button", { name: "Pulihkan akses" })).toBeDisabled();

  // tutup lalu buka lagi: kunci tetap tampil; kode benar pun ditolak selama kunci (server)
  await recDlg(page).getByRole("button", { name: "Batal" }).click();
  await page.getByRole("button", { name: "Lupa PIN pemilik?" }).click();
  await expect(recDlg(page).getByText(/^Terlalu banyak percobaan\. Coba lagi dalam 1[45]:\d\d\.$/)).toBeVisible();
  await recDlg(page).getByRole("button", { name: "Batal" }).click();

  // 15 menit berlalu (dimajukan di server dan klien dimuat ulang)
  await fetch(`${API}/__dev/recovery-unlock`, { method: "POST" });
  await page.reload();
  await page.getByRole("button", { name: /Hendra Wijaya/ }).click();
  await page.getByRole("button", { name: "Lupa PIN pemilik?" }).click();
  await fill(code, "12", "12");
  await expect(recDlg(page).getByText("PIN harus 4 digit.")).toBeVisible();
  await fill(code, "2468", "2469");
  await expect(recDlg(page).getByText("PIN dan pengulangannya tidak sama.")).toBeVisible();
  await fill(code, "1234", "1234");
  await expect(recDlg(page).getByText("PIN terlalu mudah ditebak. Hindari 1234 atau empat angka yang sama.")).toBeVisible();
  await fill(code.toLowerCase(), "2468");
  await expect(page.getByText("PIN pemilik diganti. Masuk dengan PIN baru.", { exact: true })).toBeVisible();
  await expect(page.getByText("PIN pemilik diganti. Kode pemulihan lama sudah tidak berlaku; buat kode baru di layar Pengaturan setelah masuk.")).toBeVisible();
  await expect(recDlg(page)).toHaveCount(0);

  // PIN lama ditolak, PIN baru diterima; kode lama tidak berlaku lagi
  await page.getByRole("button", { name: /Hendra Wijaya/ }).click();
  await enterPin(page, "9999");
  await expect(page.getByText("PIN tidak sesuai. Silakan coba kembali.")).toBeVisible();
  await enterPin(page, "2468");
  await expect(page.getByText("Pemilik: Hendra Wijaya")).toBeVisible();
  await nav(page).getByRole("button", { name: "Pengaturan" }).click();
  await expect(page.getByText("Belum dibuat", { exact: true })).toBeVisible();
  await nav(page).getByRole("button", { name: "Audit" }).click();
  // Audit yang ditulis server tiba lewat tarik data berkala.
  await expect(page.getByText("PIN pemilik dipulihkan dengan kode pemulihan")).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText("Kode pemulihan PIN pemilik dibuat", { exact: true })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText(code.replace(/-/g, ""))).toHaveCount(0);
});
