import { expect, test } from "@playwright/test";

const DEV = `http://localhost:${process.env.E2E_DEV_PORT ?? 5173}`;

function p95(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)]!;
}

// Proksi, bukan pengganti uji di HP RAM 3 GB: CPU dipelankan 4x lewat CDP.
for (const n of [14, 500]) {
  test(`ketukan produk ke keranjang di bawah 100 ms (p95) dengan ${n} produk, CPU 4x lebih lambat`, async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.goto(`${DEV}/spikes/perf.html?n=${n}`);
    await page.waitForFunction(() => (window as unknown as { __ready: boolean }).__ready === true);

    for (let i = 0; i < 40; i++) {
      await page.getByTestId(`p${(i % n) + 1}`).click();
    }
    await page.waitForFunction(() => (window as unknown as { __tapMs: number[] }).__tapMs.length >= 40);
    const times = await page.evaluate(() => (window as unknown as { __tapMs: number[] }).__tapMs);
    const v = p95(times);
    console.log(`n=${n} p95=${v.toFixed(1)} ms, maks=${Math.max(...times).toFixed(1)} ms`);
    expect(v).toBeLessThan(100);
  });
}
