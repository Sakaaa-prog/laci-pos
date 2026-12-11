import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const apiProxy = Object.fromEntries(["/devices", "/sync", "/health", "/__dev", "/payments", "/reports"].map((p) => [p, "http://localhost:8787"]));

export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: "autoUpdate",
      workbox: {
        // App shell, JS, CSS, dan font (woff2) di-precache agar aplikasi terbuka tanpa jaringan.
        globPatterns: ["**/*.{js,css,html,woff2,png,svg}"],
        navigateFallback: "/index.html",
      },
      manifest: {
        name: "Laci",
        short_name: "Laci",
        lang: "id",
        start_url: "/",
        display: "standalone",
        orientation: "landscape",
        theme_color: "#1B2421",
        background_color: "#EEF0EE",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
        ],
      },
    }),
  ],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
});
