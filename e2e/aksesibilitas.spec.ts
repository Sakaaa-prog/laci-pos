import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { activateDevice, login } from "./helpers";

/**
 * Pemeriksaan aksesibilitas otomatis (axe-core) tanpa mengubah tampilan. Aturan di `DILAPORKAN` hanya dilaporkan di
 * docs/AKSESIBILITAS.md (kontras warna dan hal lain yang menyentuh tampilan); semua pelanggaran lain harus nol.
 * Set A11Y_REPORT=1 untuk menulis ringkasan JSON ke e2e/test-results/axe.json.
 */
const DILAPORKAN = new Set(["color-contrast"]);
const hasil: Record<string, { id: string; impact: string | null | undefined; nodes: number; contoh: string[] }[]> = {};
const kecil: Record<string, string[]> = {};
const belumPasti: Record<string, string[]> = {};

/** Target sentuh (tombol, tautan, isian) yang terlihat dan lebih kecil dari 44 px pada salah satu sisi. */
async function targetKecil(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=button]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (r.width <= 2 || r.height <= 2 || st.visibility === "hidden" || st.display === "none" || (el as HTMLInputElement).type === "hidden") return;
      if (el.closest("[inert], [aria-hidden=true]")) return;
      if (r.height < 44 || r.width < 44) out.push(`${Math.round(r.width)}x${Math.round(r.height)} ${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}"`);
    });
    return out;
  });
}

async function scan(page: Page, nama: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  kecil[nama] = await targetKecil(page);
  belumPasti[nama] = r.incomplete.map((v) => `${v.id} (${v.nodes.length})`);
  hasil[nama] = r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, contoh: v.nodes.slice(0, 3).map((n) => n.target.join(" ") + " :: " + n.html.slice(0, 140)) }));
  if (process.env.A11Y_REPORT) {
    mkdirSync("test-results", { recursive: true });
    const lama = existsSync("test-results/axe.json") ? (JSON.parse(readFileSync("test-results/axe.json", "utf8")) as typeof hasil) : {};
    writeFileSync("test-results/axe.json", JSON.stringify({ ...lama, ...hasil }, null, 1));
    writeFileSync("test-results/axe-extra.json", JSON.stringify({ targetKecil: kecil, belumPasti }, null, 1));
  }
  if (process.env.A11Y_COLLECT) return;
  expect(kecil[nama], `${nama}: target sentuh < 44 px`).toEqual([]);
  const berat = hasil[nama]!.filter((v) => !DILAPORKAN.has(v.id));
  expect(berat, `${nama}: ${JSON.stringify(berat, null, 1)}`).toEqual([]);
}

const nav = (page: Page, nama: string) => page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: nama }).click();

test.describe("tablet kasir dan pemilik", () => {
  test.beforeEach(async ({ page }) => {
    await activateDevice(page);
    await page.goto("/");
  });

  test("layar masuk", async ({ page }) => {
    await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();
    await scan(page, "login");
    await page.getByRole("button", { name: /Dimas/ }).click();
    await scan(page, "login-pilih-pengguna");
  });

  test("kasir: jual, riwayat, shift", async ({ page }) => {
    await login(page, "Dimas Pratama", "1111");
    await nav(page, "Shift");
    await scan(page, "shift-tanpa-shift");
    await page.getByRole("button", { name: "Buka shift" }).click();
    await expect(page.getByRole("status")).toContainText("Shift dibuka");
    await scan(page, "shift-berjalan");
    await nav(page, "Jual");
    await expect(page.getByRole("button", { name: /Es Teh Manis/ }).first()).toBeVisible();
    await scan(page, "jual-kosong");
    await page.getByRole("button", { name: /Es Teh Manis/ }).first().click();
    await scan(page, "jual-keranjang");
    await nav(page, "Riwayat");
    await scan(page, "riwayat");
  });

  test("pemilik: ringkasan, menu, pengguna, audit", async ({ page }) => {
    await login(page, "Hendra Wijaya", "9999");
    await scan(page, "pemilik-riwayat");
    await nav(page, "Shift");
    await scan(page, "pemilik-shift");
    await nav(page, "Ringkasan");
    await expect(page.getByText("Omzet per jam")).toBeVisible();
    await scan(page, "ringkasan");
    await nav(page, "Menu");
    await expect(page.getByText("Kelola menu", { exact: true })).toBeVisible();
    await scan(page, "menu");
    await page.getByRole("button", { name: "Tambah menu" }).click();
    await expect(page.getByRole("dialog", { name: "Formulir menu" })).toBeVisible();
    await scan(page, "menu-formulir");
    await page.keyboard.press("Escape");
    await nav(page, "Pengguna");
    await expect(page.getByText("Kelola pengguna", { exact: true })).toBeVisible();
    await scan(page, "pengguna");
    await page.getByRole("button", { name: "Tambah pengguna" }).click();
    await expect(page.getByRole("dialog", { name: "Formulir pengguna" })).toBeVisible();
    await scan(page, "pengguna-formulir");
    await page.keyboard.press("Escape");
    await nav(page, "Audit");
    await expect(page.getByText("Log audit", { exact: true })).toBeVisible();
    await scan(page, "audit");
  });
});

test.describe("HP pemilik 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("ringkasan bisnis", async ({ page }) => {
    await activateDevice(page, "owner");
    await page.goto("/");
    await login(page, "Hendra Wijaya", "9999");
    await expect(page.getByText("Ringkasan bisnis")).toBeVisible();
    await scan(page, "hp-pemilik");
  });
});
