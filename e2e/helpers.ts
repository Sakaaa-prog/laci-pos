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
