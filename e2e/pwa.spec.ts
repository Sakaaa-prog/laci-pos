import { expect, test } from "@playwright/test";
import { activateDevice } from "./helpers";

test("PWA terpasang, manifest valid, dan terbuka tanpa jaringan", async ({ page, context }) => {
  await activateDevice(page);
  await page.goto("/");
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();

  // Tunggu service worker aktif dan mengendalikan halaman.
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((r) => navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }));
    }
    return reg.active?.state;
  });

  const manifest = await page.evaluate(async () => {
    const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href;
    return href ? ((await (await fetch(href)).json()) as { name: string; display: string; icons: { sizes: string }[] }) : null;
  });
  expect(manifest?.name).toBe("Laci");
  expect(manifest?.display).toBe("standalone");
  expect(manifest?.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();

  // Font dihosting sendiri: Space Grotesk 700 harus termuat dari cache saat offline.
  const loaded = await page.evaluate(async () => {
    await document.fonts.load("700 22px 'Space Grotesk'");
    return document.fonts.check("700 22px 'Space Grotesk'");
  });
  expect(loaded).toBe(true);
});
