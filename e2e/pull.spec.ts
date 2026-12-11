import { expect, test, type Page } from "@playwright/test";
import { activateDevice, API, login } from "./helpers";

const stats = async () => (await (await fetch(`${API}/__dev/stats`)).json()) as { transactions: number };

/** Hapus data fakta lokal seperti perangkat yang baru dipasang ulang (master data dan token perangkat tetap). */
async function wipeFacts(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("laci");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const d = open.result;
          const names = ["transactions", "shifts", "audit", "cashMovements", "voidRequests", "outbox"];
          const t = d.transaction([...names, "meta"], "readwrite");
          for (const n of names) t.objectStore(n).clear();
          t.objectStore("meta").delete("pullCursor");
          t.oncomplete = () => {
            d.close();
            resolve();
          };
          t.onerror = () => reject(t.error);
        };
      }),
  );
}

test("tarik data: setelah data lokal hilang, riwayat, shift, dan audit kembali dari server", async ({ page }) => {
  await activateDevice(page);
  await page.goto("/");
  const before = (await stats()).transactions;
  await login(page, "Dimas Pratama", "1111");
  await page.getByRole("button", { name: "Buka shift" }).click();
  await expect(page.getByRole("status")).toHaveText("Shift dibuka. Selamat bertugas.");
  await page.getByRole("button", { name: /Es Teh Manis/ }).click();
  await page.getByRole("button", { name: "Bayar Rp8.000" }).click();
  await page.getByRole("button", { name: "Uang pas" }).click();
  await page.getByRole("button", { name: "Terima tunai" }).click();
  await page.getByRole("button", { name: "Transaksi baru" }).click();
  await expect.poll(async () => (await stats()).transactions - before, { timeout: 30_000 }).toBe(1);
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();

  await wipeFacts(page);
  await page.reload();
  await login(page, "Hendra Wijaya", "9999");
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Riwayat" }).click();
  await expect(page.getByText("1× Es Teh Manis")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Rp8.000").first()).toBeVisible();
  await page.getByRole("navigation", { name: "Menu utama" }).getByRole("button", { name: "Audit" }).click();
  await expect(page.getByText("Shift dibuka dengan modal awal Rp200.000")).toBeVisible();
});
