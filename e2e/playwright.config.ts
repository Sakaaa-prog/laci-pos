import { defineConfig } from "@playwright/test";

// Memakai Chrome yang sudah terpasang di mesin (CI memasangnya lewat setup-chrome).
export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  workers: 1,
  use: { channel: "chrome", viewport: { width: 1180, height: 780 }, baseURL: "http://localhost:4173" },
  webServer: [
    { command: "pnpm --filter @laci/api dev:mem", url: "http://localhost:8787/health", reuseExistingServer: !process.env.CI, timeout: 60_000 },
    { command: "pnpm --filter @laci/web build && pnpm --filter @laci/web preview", url: "http://localhost:4173", reuseExistingServer: !process.env.CI, timeout: 120_000 },
    { command: "pnpm --filter @laci/web dev --port 5173 --strictPort", url: "http://localhost:5173", reuseExistingServer: !process.env.CI, timeout: 60_000 },
  ],
});
