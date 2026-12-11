/**
 * Server pengembangan tanpa Docker: PostgreSQL WASM (PGlite) dalam memori, dimigrasi dan diisi data contoh "Kedai Pelita".
 * Dipakai `pnpm dev:api:mem` dan uji e2e. Rute /__dev/* hanya ada di server ini, tidak di server produksi.
 */
import { serve } from "@hono/node-server";
import { createDevRoutes, FakePushSender } from "./devRoutes";
import { createWebPushSender, generateVapid } from "./modules/notify";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

const db = await createTestDb();
await migrate(db);
const seed = await seedKedaiPelita(db);

if (process.env.NODE_ENV === "production") throw new Error("dev-mem tidak boleh dijalankan di produksi.");
// Push: PUSH_FAKE=1 (uji e2e) mencatat kiriman tanpa menghubungi layanan push; selain itu pengiriman sungguhan dengan kunci VAPID baru
// (atau dari VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY). Langganan lama tidak berlaku lagi setelah server dev dimulai ulang (data di memori).
const fakePush = process.env.PUSH_FAKE === "1" ? new FakePushSender() : undefined;
const vapid = process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY, subject: process.env.VAPID_SUBJECT ?? "mailto:admin@laci.invalid" } : generateVapid();
const dev = createDevRoutes(db, seed, { fakePush });
dev.route("/", createApp({ db, limits: { activatePerMin: 100_000 }, push: { sender: fakePush ?? createWebPushSender(vapid), publicKey: vapid.publicKey, windowMs: Number(process.env.PUSH_WINDOW_MS ?? 10_000) } })); // e2e mengaktifkan perangkat berkali-kali

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: dev.fetch, port });
console.log(`API dev (memori) di http://localhost:${port}`);
