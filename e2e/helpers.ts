import { expect, type Page } from "@playwright/test";

/** Port server uji dapat diganti lewat E2E_API_PORT agar tidak bentrok dengan server dev yang sedang berjalan. */
export const API = `http://localhost:${process.env.E2E_API_PORT ?? 8787}`;

export async function linkToken(kind: "register" | "owner" = "register"): Promise<string> {
  const r = await fetch(`${API}/__dev/link?kind=${kind}`, { method: "POST" });
  return ((await r.json()) as { token: string }).token;
}

/** Aktifkan perangkat lewat tautan sekali pakai dan tunggu snapshot tersimpan. */
export async function activateDevice(page: Page, kind: "register" | "owner" = "register") {
  // Perangkat laci yang baru diaktifkan menarik data gerai dari server, jadi server dikosongkan dulu agar uji tidak saling memengaruhi.
  if (kind === "register") await fetch(`${API}/__dev/reset`, { method: "POST" });
  await page.goto(`/aktivasi?t=${await linkToken(kind)}`);
  await page.waitForURL((u) => u.pathname === "/");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open("laci");
            open.onsuccess = () => {
              const db = open.result;
              if (!db.objectStoreNames.contains("products")) return resolve(0);
              const c = db.transaction("products", "readonly").objectStore("products").count();
              c.onsuccess = () => resolve(c.result);
            };
          }),
      ),
    )
    .toBe(14);
}

export async function enterPin(page: Page, pin: string) {
  for (const d of pin) await page.getByRole("button", { name: d, exact: true }).click();
}

export async function login(page: Page, name: string, pin: string) {
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await enterPin(page, pin);
}

/** Tunggu service worker aktif dan mengendalikan halaman (syarat uji offline). */
export async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((r) => navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }));
    }
  });
}

/**
 * Siapkan permintaan void yang menunggu di server dev lewat perangkat laci (tanpa UI): satu shift, lalu tiap elemen `voids`
 * menjadi satu penjualan tunai dengan permintaan void. Mengosongkan data fakta lebih dulu.
 */
export async function seedVoids(voids: { items: { name: string; price: number; qty: number }[]; reason: string }[]) {
  await fetch(`${API}/__dev/reset`, { method: "POST" });
  const call = async (path: string, token: string | null, body?: unknown) => {
    const res = await fetch(API + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return (await res.json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const device = (await call("/devices/activate", null, { token: await linkToken("register") })).deviceToken as string;
  const snap = await call("/sync/snapshot", device);
  const cashier = snap.users.find((u: { role: string }) => u.role === "cashier");
  const reg = snap.register.id as string;
  const shiftId = crypto.randomUUID();
  const base = Date.now() - 200_000;
  let seq = 0;
  const env = (type: string, payload: unknown) => ({ id: crypto.randomUUID(), seq: seq++, type, clientTs: Date.now(), schemaVersion: 1, payload });
  const mutations = [env("shift.open", { shiftId, registerId: reg, cashierId: cashier.id, cashierName: cashier.name, label: null, openedAt: Date.now() - 600_000, openingCash: 0 })];
  voids.forEach((v, i) => {
    const items = v.items.map((it) => ({ id: crypto.randomUUID(), productId: null, name: it.name, detail: "", unitPrice: it.price, qty: it.qty, lineTotal: it.price * it.qty, modifiers: [] }));
    const total = items.reduce((a, it) => a + it.lineTotal, 0);
    const id = crypto.randomUUID();
    mutations.push(
      env("sale.create", { id, shiftId, registerId: reg, receiptNo: i + 1, cashierId: cashier.id, cashierName: cashier.name, createdAt: base - 100_000, discountPercent: 0, subtotal: total, discount: 0, total, items, payment: { method: "tunai", amount: total, tendered: total, reference: null } }),
      env("void.request", { id: crypto.randomUUID(), transactionId: id, reason: v.reason, requestedBy: cashier.id, requestedByName: cashier.name, at: base + i * 1000 }),
    );
  });
  const r = await call("/sync/push", device, { mutations });
  if (r.results.some((x: { status: string }) => x.status === "rejected")) throw new Error(`seedVoids ditolak: ${JSON.stringify(r)}`);
}

/** PNG 1×1 sah untuk menguji unggah gambar QRIS. */
export const TINY_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

/** Pemilik mengatur rekening (BCA 1234567890 a.n. Kedai Pelita) dan, bila diminta, gambar QRIS lewat layar Pengaturan, lalu keluar. */
export async function configurePayments(page: Page, opts: { qris?: boolean } = {}) {
  await login(page, "Hendra Wijaya", "9999");
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Pengaturan" }).click();
  await page.getByLabel("Bank").fill("BCA");
  await page.getByLabel("Nomor rekening").fill("1234567890");
  await page.getByLabel("Atas nama").fill("Kedai Pelita");
  if (opts.qris) await page.locator("#qrisfile").setInputFiles({ name: "qris.png", mimeType: "image/png", buffer: TINY_PNG });
  await page.getByRole("button", { name: "Simpan pengaturan" }).click();
  await expect(page.getByText("Pengaturan disimpan.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page.getByRole("heading", { name: /^Masuk ke / })).toBeVisible();
}
