import { expect, test } from "@playwright/test";
import { activateDevice } from "./helpers";

/** Layar masuk di semua lebar: panel PIN selebar kartu saat menumpuk, keypad 3 kolom terpusat dan tidak terpotong. */
for (const width of [320, 360, 390, 600, 768, 1024]) {
  test(`layar masuk ${width} px: panel PIN dan keypad rata dan terpusat`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await activateDevice(page, "register");
    await page.goto("/");
    const card = page.locator("[data-card=login]");
    await expect(card).toBeVisible();
    const c = (await card.boundingBox())!;
    const p = (await page.locator("[data-panel=pin]").boundingBox())!;
    const k = (await page.locator("[data-pinpad]").boundingBox())!;
    const tol = 1.5;
    if (c.width < 602) {
      // menumpuk: panel sama lebar dengan isi kartu (kartu dikurangi garis tepi 1 px kiri-kanan)
      expect(Math.abs(p.width - (c.width - 2))).toBeLessThanOrEqual(tol);
      expect(Math.abs(p.x - (c.x + 1))).toBeLessThanOrEqual(tol);
    } else {
      expect(Math.abs(p.width - 300)).toBeLessThanOrEqual(tol);
    }
    expect(Math.abs(k.x + k.width / 2 - (p.x + p.width / 2))).toBeLessThanOrEqual(tol); // keypad di tengah panel
    expect(k.x).toBeGreaterThanOrEqual(p.x - tol);
    expect(k.x + k.width).toBeLessThanOrEqual(p.x + p.width + tol); // tidak terpotong
    expect(k.x + k.width).toBeLessThanOrEqual(width + tol);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); // tanpa geser horizontal
  });
}
