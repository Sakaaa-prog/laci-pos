import { defineConfig } from "@playwright/test";

// Memakai Chrome yang sudah terpasang di mesin (CI memasangnya lewat setup-chrome).
// Port dapat diganti (E2E_API_PORT, E2E_WEB_PORT, E2E_DEV_PORT) bila port bawaan sudah dipakai server dev lain.
const api = process.env.E2E_API_PORT ?? "8787";
const web = process.env.E2E_WEB_PORT ?? "4173";
const dev = process.env.E2E_DEV_PORT ?? "5173";
const reuse = !process.env.CI;

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  workers: 1,
  use: { channel: "chrome", viewport: { width: 1180, height: 780 }, baseURL: `http://localhost:${web}` },
  webServer: [
    { command: "pnpm --filter @laci/api dev:mem", env: { PORT: api, PUSH_FAKE: "1", PUSH_WINDOW_MS: "300", DEV_HOST: "0.0.0.0" /* uji devroutes memeriksa penolakan lewat alamat LAN, jadi di sini sengaja terbuka */ }, url: `http://localhost:${api}/health`, reuseExistingServer: reuse, timeout: 60_000 },
    { command: `pnpm --filter @laci/web build && pnpm --filter @laci/web exec vite preview --port ${web} --strictPort`, env: { API_PORT: api }, url: `http://localhost:${web}`, reuseExistingServer: reuse, timeout: 120_000 },
    { command: `pnpm --filter @laci/web dev --port ${dev} --strictPort`, env: { API_PORT: api }, url: `http://localhost:${dev}`, reuseExistingServer: reuse, timeout: 60_000 },
  ],
});
