import { expect, test, type Page } from "@playwright/test";

async function linkToken(kind: "register" | "owner" = "register"): Promise<string> {
  const r = await fetch(`http://localhost:8787/__dev/link?kind=${kind}`, { method: "POST" });
  return ((await r.json()) as { token: string }).token;
}

const count = (page: Page, table: string) =>
  page.evaluate(
    (t) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("laci");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction(t, "readonly").objectStore(t).count();
          tx.onsuccess = () => resolve(tx.result);
        };
      }),
    table,
  );

test("tautan aktivasi menyimpan perangkat dan snapshot katalog, lalu tautan tidak bisa dipakai lagi", async ({ page }) => {
  const token = await linkToken();
  await page.goto(`/aktivasi?t=${token}`);
  await page.waitForURL((u) => u.pathname === "/");
  await expect.poll(() => count(page, "products")).toBe(14);
  expect(await count(page, "users")).toBe(3);
  expect(await count(page, "modifierOptions")).toBe(7);
  expect(page.url()).not.toContain(token);

  // Tautan yang sama ditolak server (sekali pakai).
  const again = await page.evaluate(async (t) => (await fetch("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: t }) })).status, token);
  expect(again).toBe(410);
});
