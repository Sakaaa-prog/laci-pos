import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { login, TINY_PNG } from "./helpers";

const API = "http://localhost:8898";
const OUT = "../docs/screens";
const TABLET = { width: 1180, height: 780 };
const PHONE = { width: 390, height: 844 };
const attempt = async (label: string, fn: () => Promise<unknown>) => {
  try {
    await fn();
  } catch (e) {
    failed.push(`${label}: ${String(e).split("\n")[0]}`);
  }
};
const done: string[] = [];
const failed: string[] = [];

async function shot(page: Page, name: string, fn?: () => Promise<void>) {
  try {
    if (fn) await fn();
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${OUT}/${name}.png` });
    done.push(name);
  } catch (e) {
    failed.push(`${name}: ${String(e).split("\n")[0]}`);
  }
}

async function device(browser: Browser, kind: "register" | "owner", viewport: { width: number; height: number }) {
  const ctx = await browser.newContext({ viewport, baseURL: "http://localhost:4898" });
  const page = await ctx.newPage();
  const token = ((await (await fetch(`${API}/__dev/link?kind=${kind}`, { method: "POST" })).json()) as { token: string }).token;
  await page.goto(`/aktivasi?t=${token}`);
  await page.waitForURL((u) => u.pathname === "/");
  await expect(page.getByRole("heading", { name: /^Masuk ke / })).toBeVisible();
  await page.waitForTimeout(2500); // snapshot tersimpan
  return page;
}

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name }).click();

test("tangkapan layar semua layar", async ({ browser }) => {
  mkdirSync(OUT, { recursive: true });

  // ===== Pemilik di tablet =====
  const owner = await device(browser, "register", TABLET); // tablet kasir yang dipakai pemilik masuk
  await shot(owner, "01-login-tablet");
  await shot(owner, "02-login-pilih-pemilik", async () => void (await owner.getByRole("button", { name: /Hendra/ }).click()));
  await shot(owner, "03-lupa-pin-dialog", async () => void (await owner.getByRole("button", { name: "Lupa PIN pemilik?" }).click()));
  await owner.keyboard.press("Escape");
  await owner.reload();
  await login(owner, "Hendra Wijaya", "9999");
  await owner.waitForTimeout(1200);
  await shot(owner, "10-pemilik-ringkasan", async () => void (await nav(owner, "Ringkasan")));
  await shot(owner, "11-pemilik-menu", async () => void (await nav(owner, "Menu")));
  await shot(owner, "12-pemilik-menu-form", async () => void (await owner.getByRole("button", { name: /Tambah menu/ }).click()));
  await owner.keyboard.press("Escape");
  await shot(owner, "13-pemilik-pengguna", async () => void (await nav(owner, "Pengguna")));
  await shot(owner, "14-pemilik-audit", async () => void (await nav(owner, "Audit")));
  await shot(owner, "15-pemilik-riwayat", async () => void (await nav(owner, "Riwayat")));
  await shot(owner, "16-pemilik-pengaturan-kosong", async () => void (await nav(owner, "Pengaturan")));
  await shot(owner, "17-pemilik-pengaturan-terisi", async () => {
    await owner.getByLabel("Bank").fill("BCA");
    await owner.getByLabel("Nomor rekening").fill("1234567890");
    await owner.getByLabel("Atas nama").fill("Kedai Pelita");
    await owner.locator("#qrisfile").setInputFiles({ name: "qris.png", mimeType: "image/png", buffer: TINY_PNG });
    await owner.getByRole("button", { name: "Simpan pengaturan" }).click();
    await expect(owner.getByText("Pengaturan disimpan.", { exact: true })).toBeVisible();
  });
  await shot(owner, "18-pemilik-kode-pemulihan", async () => {
    await owner.getByRole("button", { name: /kode pemulihan/i }).first().click();
    await expect(owner.getByRole("dialog")).toBeVisible();
  });
  await owner.getByRole("button", { name: "Saya sudah menyimpan kode" }).click();

  // ===== Kasir (tablet) =====
  await owner.getByRole("button", { name: "Keluar" }).click();
  await expect(owner.getByRole("heading", { name: /^Masuk ke / })).toBeVisible();
  await owner.waitForTimeout(16_000); // pengaturan baru sampai lewat sinkronisasi
  await login(owner, "Dimas Pratama", "1111");
  await shot(owner, "20-kasir-buka-shift");
  await owner.getByRole("button", { name: "Buka shift" }).click();
  await expect(owner.getByText(/Kasir: Dimas Pratama/)).toBeVisible();
  await shot(owner, "21-kasir-jual-kosong");
  await owner.getByRole("button", { name: /Kopi Susu/ }).first().click();
  await shot(owner, "22-kasir-modifier-dialog");
  await attempt("tambah-kopi", async () => void (await owner.getByRole("button", { name: /^Tambah ·/ }).click()));
  await attempt("teh", async () => void (await owner.getByRole("button", { name: /Es Teh Manis/ }).first().click()));
  await attempt("croissant", async () => void (await owner.getByRole("button", { name: /Croissant/ }).first().click()));
  await shot(owner, "23-kasir-keranjang");
  await attempt("aksi", async () => void (await owner.getByRole("button", { name: /^Bayar Rp/ }).click()));
  await shot(owner, "24-bayar-tunai");
  await shot(owner, "25-bayar-qris", async () => void (await owner.getByRole("button", { name: "QRIS" }).click()));
  await shot(owner, "26-bayar-transfer", async () => void (await owner.getByRole("button", { name: "Transfer" }).click()));
  await shot(owner, "27-bayar-debit", async () => void (await owner.getByRole("button", { name: "Debit" }).click()));
  await attempt("aksi", async () => void (await owner.getByRole("button", { name: "Tunai" }).click()));
  await attempt("aksi", async () => void (await owner.getByRole("button", { name: "Uang pas" }).click()));
  await attempt("aksi", async () => void (await owner.getByRole("button", { name: "Terima tunai" }).click()));
  await shot(owner, "28-bayar-berhasil");
  await attempt("aksi", async () => void (await owner.getByRole("button", { name: "Transaksi baru" }).click()));
  await shot(owner, "29-kasir-riwayat", async () => void (await nav(owner, "Riwayat")));
  await shot(owner, "30-kasir-riwayat-rincian", async () => void (await owner.getByText(/^#\d+$/).first().click()));
  await shot(owner, "31-kasir-shift", async () => void (await nav(owner, "Shift")));
  await shot(owner, "32-kasir-offline", async () => {
    await owner.context().setOffline(true);
    await nav(owner, "Jual");
    await owner.waitForTimeout(5000);
  });
  await owner.context().setOffline(false);

  // ===== HP pemilik (390 px) =====
  const phone = await device(browser, "owner", PHONE);
  await shot(phone, "40-hp-login");
  await login(phone, "Hendra Wijaya", "9999");
  await phone.waitForTimeout(1500);
  await shot(phone, "41-hp-ringkasan");
  await shot(phone, "42-hp-ringkasan-7hari", async () => void (await phone.getByRole("button", { name: "7 hari" }).click()));
  await shot(phone, "43-hp-void-pin", async () => void (await phone.getByRole("button", { name: "Setujui" }).first().click()));
  await phone.screenshot({ path: `${OUT}/44-hp-penuh.png`, fullPage: true }).then(() => done.push("44-hp-penuh"));

  writeFileSync(`${OUT}/_hasil.json`, JSON.stringify({ done, failed }, null, 2));
  console.log(`TANGKAPAN LAYAR: ${done.length} berhasil, ${failed.length} gagal`);
  failed.forEach((f) => console.log("GAGAL " + f));
});
