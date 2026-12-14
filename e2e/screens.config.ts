import { defineConfig } from "@playwright/test";

/**
 * Pengambilan tangkapan layar semua layar (`pnpm screens`): server demo sendiri dengan data riwayat 7 hari di port 8898/4898,
 * folder data dibuat baru tiap kali. Tidak ikut `pnpm e2e` (berkas `screens.capture.ts` bukan `*.spec.ts`).
 */
export default defineConfig({
  testDir: ".",
  testMatch: "screens.capture.ts",
  timeout: 300_000,
  workers: 1,
  use: { actionTimeout: 8000, channel: "chrome", viewport: { width: 1180, height: 780 }, baseURL: "http://localhost:4898" },
  webServer: [
    { command: "rm -rf ../.data/screens && pnpm --filter @laci/api dev:mem", env: { PORT: "8898", DEV_DATA_DIR: "../../.data/screens", DEMO_HISTORY: "1" }, url: "http://localhost:8898/health", reuseExistingServer: false, timeout: 120_000 },
    { command: "pnpm --filter @laci/web build && pnpm --filter @laci/web exec vite preview --port 4898 --strictPort", env: { API_PORT: "8898" }, url: "http://localhost:4898", reuseExistingServer: false, timeout: 180_000 },
  ],
});
