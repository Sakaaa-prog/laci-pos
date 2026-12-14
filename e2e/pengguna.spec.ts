import { expect, test, type Page } from "@playwright/test";
import { activateDevice, enterPin, login } from "./helpers";

test.beforeEach(async ({ page }) => {
  await activateDevice(page);
  await page.goto("/");
});

const nav = (page: Page) => page.getByRole("navigation", { name: "Menu utama" });
const openUsers = async (page: Page) => {
  await login(page, "Hendra Wijaya", "9999");
  await nav(page).getByRole("button", { name: "Pengguna" }).click();
  await expect(page.getByText("Kelola pengguna", { exact: true })).toBeVisible();
};
const dlg = (page: Page) => page.getByRole("dialog", { name: "Formulir pengguna" });
const row = (page: Page, name: string) => page.locator("div.row", { hasText: name });

test("menu Pengguna hanya untuk pemilik: kasir tidak melihatnya", async ({ page }) => {
  await login(page, "Dimas Pratama", "1111");
  await expect(nav(page).getByRole("button", { name: "Pengguna" })).toHaveCount(0);
});

test("daftar pengguna, validasi formulir, tambah kasir yang langsung bisa masuk, dan audit tanpa PIN", async ({ page }) => {
  await openUsers(page);
  await expect(page.getByText("Hanya pemilik yang dapat menambah kasir, mengatur jadwal shift, mengganti PIN, dan membuka kunci PIN.")).toBeVisible();
  await expect(row(page, "Dimas Pratama")).toContainText("Pagi 07:00–15:00");
  await expect(row(page, "Dimas Pratama")).toContainText("Aktif");
  await expect(row(page, "Hendra Wijaya")).toContainText("Akses penuh");

  const err = async (name: string, pin: string, pin2: string, text: string) => {
    await dlg(page).getByLabel("Nama lengkap").fill(name);
    await dlg(page).getByLabel("PIN (4 digit)").fill(pin);
    await dlg(page).getByLabel("Ulangi PIN").fill(pin2);
    await dlg(page).getByRole("button", { name: "Simpan pengguna" }).click();
    await expect(dlg(page).getByText(text, { exact: true })).toBeVisible();
  };
  await page.getByRole("button", { name: "Tambah pengguna" }).click();
  await err("", "2468", "2468", "Isi nama pengguna.");
  await err("dimas pratama", "2468", "2468", "Nama pengguna sudah dipakai.");
  await err("Sari Dewi", "24", "24", "PIN harus 4 digit.");
  await err("Sari Dewi", "2468", "2469", "PIN dan pengulangannya tidak sama.");
  await err("Sari Dewi", "1234", "1234", "PIN terlalu mudah ditebak. Hindari 1234 atau empat angka yang sama.");
  await err("Sari Dewi", "7777", "7777", "PIN terlalu mudah ditebak. Hindari 1234 atau empat angka yang sama.");
  await dlg(page).getByRole("button", { name: "Atur sendiri" }).click();
  await dlg(page).getByLabel("Jam mulai").fill("0730");
  await expect(dlg(page).getByLabel("Jam mulai")).toHaveValue("07:30");
  await dlg(page).getByLabel("Jam selesai").fill("0700");
  await err("Sari Dewi", "2468", "2468", "Jam selesai harus setelah jam mulai.");
  await dlg(page).getByLabel("Jam selesai").fill("1600");
  await dlg(page).getByRole("button", { name: "Simpan pengguna" }).click();
  await expect(page.getByRole("status")).toHaveText("Pengguna disimpan.");
  await expect(row(page, "Sari Dewi")).toContainText("Khusus 07:30–16:00");
  await expect(row(page, "Sari Dewi")).toContainText("Kasir");

  await nav(page).getByRole("button", { name: "Audit" }).click();
  await expect(page.getByText("Login, shift, kas, perubahan menu, pengguna, dan pengaturan gerai, serta pembatalan transaksi tercatat permanen dan tidak dapat diubah.")).toBeVisible();
  await expect(page.getByText("Pengguna ditambah: Sari Dewi (Kasir, Khusus 07:30–16:00)")).toBeVisible();
  await expect(page.getByText(/2468/)).toHaveCount(0);

  // kasir baru masuk dengan PIN-nya, bahkan tanpa koneksi
  await page.getByRole("button", { name: "Keluar" }).click();
  await page.context().setOffline(true);
  await login(page, "Sari Dewi", "2468");
  await expect(page.getByText("Kasir: Sari Dewi", { exact: false })).toBeVisible();
  await page.context().setOffline(false);
});

test("ubah nama dan jadwal, atur ulang PIN, nonaktifkan lalu aktifkan kembali", async ({ page }) => {
  await openUsers(page);
  await row(page, "Rina Lestari").getByRole("button", { name: "Ubah pengguna" }).click();
  await expect(dlg(page).getByText("PIN tidak dapat dilihat lagi. Jika lupa, atur ulang PIN baru.")).toBeVisible();
  await dlg(page).getByLabel("Nama lengkap").fill("Rina Lestari Putri");
  await dlg(page).getByRole("button", { name: "Pagi 07:00–15:00" }).click();
  await dlg(page).getByRole("button", { name: "Atur ulang PIN" }).click();
  await dlg(page).getByLabel("PIN baru").fill("8642");
  await dlg(page).getByLabel("Ulangi PIN").fill("8642");
  await dlg(page).getByRole("button", { name: "Simpan pengguna" }).click();
  await expect(page.getByRole("status")).toHaveText("Pengguna disimpan.");
  await expect(row(page, "Rina Lestari Putri")).toContainText("Pagi 07:00–15:00");

  await row(page, "Rina Lestari Putri").getByRole("button", { name: "Ubah pengguna" }).click();
  await dlg(page).getByText("Boleh masuk").locator("xpath=following-sibling::div").getByRole("button", { name: "Tidak" }).click();
  await dlg(page).getByRole("button", { name: "Simpan pengguna" }).click();
  await expect(row(page, "Rina Lestari Putri")).toContainText("Nonaktif");

  await nav(page).getByRole("button", { name: "Audit" }).click();
  await expect(page.getByText("Pengguna Rina Lestari diubah: nama Rina Lestari menjadi Rina Lestari Putri, jadwal Siang 15:00–23:00 menjadi Pagi 07:00–15:00, PIN diatur ulang")).toBeVisible();
  await expect(page.getByText("Pengguna Rina Lestari Putri diubah: dinonaktifkan")).toBeVisible();

  // pengguna nonaktif tidak muncul di layar masuk
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page.getByRole("button", { name: /Rina Lestari/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Dimas Pratama/ })).toBeVisible();

  await login(page, "Hendra Wijaya", "9999");
  await nav(page).getByRole("button", { name: "Pengguna" }).click();
  await row(page, "Rina Lestari Putri").getByRole("button", { name: "Ubah pengguna" }).click();
  await dlg(page).getByText("Boleh masuk").locator("xpath=following-sibling::div").getByRole("button", { name: "Ya" }).click();
  await dlg(page).getByRole("button", { name: "Simpan pengguna" }).click();
  await expect(row(page, "Rina Lestari Putri")).toContainText("Aktif");
  await page.getByRole("button", { name: "Keluar" }).click();
  await login(page, "Rina Lestari Putri", "8642"); // PIN baru berlaku
  await expect(page.getByText("Kasir: Rina Lestari Putri", { exact: false })).toBeVisible();
});

test("shift berjalan menghalangi penonaktifan; pemilik tidak punya jadwal dan tidak dapat dinonaktifkan", async ({ page }) => {
  await login(page, "Dimas Pratama", "1111");
  await page.getByRole("button", { name: "Buka shift" }).click();
  await expect(page.getByText(/Kasir: Dimas Pratama · Shift Pagi sejak/)).toBeVisible();
  await page.getByRole("button", { name: "Keluar" }).click();

  await login(page, "Hendra Wijaya", "9999");
  await nav(page).getByRole("button", { name: "Pengguna" }).click();
  await expect(row(page, "Dimas Pratama")).toContainText("Kasir · Shift berjalan");
  await row(page, "Dimas Pratama").getByRole("button", { name: "Ubah pengguna" }).click();
  await dlg(page).getByText("Boleh masuk").locator("xpath=following-sibling::div").getByRole("button", { name: "Tidak" }).click();
  await dlg(page).getByRole("button", { name: "Simpan pengguna" }).click();
  await expect(dlg(page).getByText("Tutup shift Dimas Pratama terlebih dahulu sebelum menonaktifkan.")).toBeVisible();
  await dlg(page).getByRole("button", { name: "Batal" }).click();
  await expect(row(page, "Dimas Pratama")).toContainText("Aktif");

  await row(page, "Hendra Wijaya").getByRole("button", { name: "Ubah pengguna" }).click();
  await expect(dlg(page).getByText("Pemilik selalu memiliki akses penuh. Jadwal shift tidak berlaku.")).toBeVisible();
  await expect(dlg(page).getByText("Jadwal shift", { exact: true })).toHaveCount(0);
  await expect(dlg(page).getByText("Boleh masuk")).toHaveCount(0);
});

test("PIN terkunci tampil dengan hitung mundur dan Buka kunci memulihkan masuk; offline ditolak dengan teks desain", async ({ page }) => {
  await page.getByRole("button", { name: /Dimas Pratama/ }).click();
  for (let i = 0; i < 4; i++) {
    await enterPin(page, "0000");
    await expect(page.getByText("PIN tidak sesuai. Silakan coba kembali.")).toBeVisible();
    await page.getByRole("button", { name: "Kosongkan", exact: true }).click();
    await expect(page.getByText("PIN tidak sesuai. Silakan coba kembali.")).toHaveCount(0);
  }
  await enterPin(page, "0000");
  await expect(page.getByText(/^Terlalu banyak percobaan\. Coba lagi dalam 0[0-5]:\d\d\.$/)).toBeVisible();
  await openUsers(page); // kunci hanya milik Dimas; kartu pemilik tetap bisa dipilih
  await expect(row(page, "Dimas Pratama")).toContainText(/PIN terkunci · 0[0-5]:\d\d/);
  await expect(row(page, "Rina Lestari")).not.toContainText("PIN terkunci");

  await page.context().setOffline(true);
  await row(page, "Dimas Pratama").getByRole("button", { name: "Buka kunci PIN" }).click();
  await expect(page.getByRole("status")).toHaveText("PIN belum dibuka. Pastikan perangkat online, lalu coba lagi.");
  await expect(row(page, "Dimas Pratama")).toContainText("PIN terkunci");
  await page.context().setOffline(false);

  await row(page, "Dimas Pratama").getByRole("button", { name: "Buka kunci PIN" }).click();
  await expect(page.getByRole("status")).toHaveText("PIN Dimas Pratama dibuka. Silakan masuk kembali.");
  await expect(row(page, "Dimas Pratama")).toContainText("Aktif");
  await nav(page).getByRole("button", { name: "Audit" }).click();
  await expect(page.getByText("PIN Dimas Pratama dibuka kuncinya")).toBeVisible();
  await page.getByRole("button", { name: "Keluar" }).click();
  await login(page, "Dimas Pratama", "1111");
  await expect(page.getByText(/Kasir: Dimas Pratama|Hitung kas awal/).first()).toBeVisible();
});
