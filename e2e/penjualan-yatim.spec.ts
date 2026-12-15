import { expect, test } from "@playwright/test";
import { activateDevice, API, linkToken, login, waitForServiceWorker } from "./helpers";

test.use({ viewport: { width: 1024, height: 700 } });

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Tablet kasir (tanpa UI) mengirim penjualan yang shift-nya tidak pernah diterima server (buka shift ditolak) dan satu lagi setelah shiftnya ditutup. */
async function seedYatim() {
  await fetch(`${API}/__dev/reset`, { method: "POST" });
  const call = async (path: string, token: string | null, body?: unknown): Promise<Json> => {
    const res = await fetch(API + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return (await res.json()) as Json;
  };
  const device = (await call("/devices/activate", null, { token: await linkToken("register") })).deviceToken as string;
  const snap = await call("/sync/snapshot", device);
  const cashier = snap.users.find((u: { role: string }) => u.role === "cashier");
  const reg = snap.register.id as string;
  let seq = 0;
  const env = (type: string, payload: unknown) => ({ id: crypto.randomUUID(), seq: seq++, type, clientTs: Date.now(), schemaVersion: 1, payload });
  const sale = (shiftId: string, receiptNo: number, createdAt: number) => {
    const item = { id: crypto.randomUUID(), productId: null, name: "Teh Tarik", detail: "", unitPrice: 15000, qty: 1, lineTotal: 15000, modifiers: [] };
    return env("sale.create", { id: crypto.randomUUID(), shiftId, registerId: reg, receiptNo, cashierId: cashier.id, cashierName: cashier.name, createdAt, discountPercent: 0, subtotal: 15000, discount: 0, total: 15000, items: [item], payment: { method: "tunai", amount: 15000, tendered: 15000, reference: null } });
  };
  const lost = crypto.randomUUID();
  const closed = crypto.randomUUID();
  const t0 = Date.now() - 120_000;
  const r = await call("/sync/push", device, {
    mutations: [
      env("shift.open", { shiftId: lost, registerId: crypto.randomUUID(), cashierId: cashier.id, cashierName: cashier.name, label: null, openedAt: t0, openingCash: 0 }), // ditolak: laci salah
      sale(lost, 901, Date.now() - 60_000),
      env("shift.open", { shiftId: closed, registerId: reg, cashierId: cashier.id, cashierName: cashier.name, label: null, openedAt: t0 - 5000, openingCash: 0 }),
      env("shift.close", { shiftId: closed, registerId: reg, closedAt: t0, countedCash: 0, expectedCash: 0 }),
      sale(closed, 902, t0 + 30_000),
    ],
  });
  return r.results as { status: string; reason?: string }[];
}

test("penjualan dengan shift ditolak atau sudah tertutup tetap diterima server dan muncul di Riwayat dan Audit pemilik", async ({ page }) => {
  const results = await seedYatim();
  expect(results.map((x) => x.status)).toEqual(["rejected", "applied", "applied", "applied", "applied"]);
  expect(results[0]?.reason).toBe("register_mismatch");

  await activateDevice(page, "owner");
  await page.goto("/");
  await waitForServiceWorker(page);
  await login(page, "Hendra Wijaya", "9999");
  const nav = page.getByRole("navigation", { name: "Menu utama" });

  await nav.getByRole("button", { name: "Audit" }).click();
  await expect(page.getByText("Penjualan #901 (Rp15.000) diterima tanpa shift yang dikenal, perlu ditinjau")).toBeVisible();
  await expect(page.getByText("Penjualan #902 (Rp15.000) diterima setelah shiftnya ditutup, perlu ditinjau")).toBeVisible();

  await nav.getByRole("button", { name: "Riwayat" }).click();
  await expect(page.getByText("#901").first()).toBeVisible();
  await expect(page.getByText("#902").first()).toBeVisible();
});
