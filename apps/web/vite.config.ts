import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { API_PROXY_PATHS } from "./proxyPaths";

const apiProxy = Object.fromEntries(API_PROXY_PATHS.map((p) => [p, `http://localhost:${process.env.API_PORT ?? 8787}`]));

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
        // Penangan notifikasi push (sw-notif.js di folder public; namanya tidak boleh diawali rute API, mis. "push").
        importScripts: ["sw-notif.js"],
        // Foto menu: kuncinya acak dan isinya tak pernah berubah, jadi cukup disimpan sekali agar tampil juga saat offline.
        runtimeCaching: [{ urlPattern: ({ url }: { url: URL }) => url.pathname.startsWith("/media/"), handler: "CacheFirst", options: { cacheName: "foto-menu", expiration: { maxEntries: 300 }, cacheableResponse: { statuses: [200] } } }],
        navigateFallbackDenylist: [/^\/media\//, /^\/menu/, /^\/reports/, /^\/sync/, /^\/auth/, /^\/void/, /^\/push/, /^\/users/],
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
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    // Hash PIN (PBKDF2 120.000 putaran) lambat saat CPU sibuk; batas bawaan 5 dtk membuat tes kadang gagal karena beban, bukan logika.
    testTimeout: 20_000,
    hookTimeout: 30_000,
    pool: "forks",
    poolOptions: { forks: { minForks: 1, maxForks: 3 } },
  },
});
