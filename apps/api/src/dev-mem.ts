/**
 * Server pengembangan tanpa Docker: PostgreSQL WASM (PGlite) dalam memori, dimigrasi dan diisi data contoh "Kedai Pelita".
 * Dipakai `pnpm dev:api:mem` dan uji e2e. Rute /__dev/* hanya ada di server ini, tidak di server produksi.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { seedDemoHistory } from "./demoData";
import { createDevRoutes, FakePushSender } from "./devRoutes";
import { createWebPushSender, generateVapid } from "./modules/notify";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

// DEV_DATA_DIR: simpan data di folder (demo tahan restart). Tanpa itu, data hanya di memori seperti biasa (uji e2e).
const dataDir = process.env.DEV_DATA_DIR;
if (dataDir) mkdirSync(dataDir, { recursive: true });
const db = await createTestDb(dataDir ? `${dataDir}/pg` : undefined);
await migrate(db);
const existing = dataDir ? (await db.query<{ tenant_id: string; outlet_id: string; id: string }>("SELECT r.tenant_id, r.outlet_id, r.id FROM registers r ORDER BY r.id LIMIT 1")).rows[0] : undefined;
const seed = existing ? ({ tenantId: existing.tenant_id, outletId: existing.outlet_id, registerId: existing.id } as Awaited<ReturnType<typeof seedKedaiPelita>>) : await seedKedaiPelita(db);

if (process.env.NODE_ENV === "production") throw new Error("dev-mem tidak boleh dijalankan di produksi.");
// Push: PUSH_FAKE=1 (uji e2e) mencatat kiriman tanpa menghubungi layanan push; selain itu pengiriman sungguhan dengan kunci VAPID baru
// (atau dari VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY). Langganan lama tidak berlaku lagi setelah server dev dimulai ulang (data di memori).
const fakePush = process.env.PUSH_FAKE === "1" ? new FakePushSender() : undefined;
const vapidFile = dataDir ? `${dataDir}/vapid.json` : undefined;
const savedVapid = vapidFile && existsSync(vapidFile) ? (JSON.parse(readFileSync(vapidFile, "utf8")) as { publicKey: string; privateKey: string; subject: string }) : undefined;
const vapid = savedVapid ?? (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY, subject: process.env.VAPID_SUBJECT ?? "mailto:admin@laci.invalid" } : generateVapid());
if (vapidFile && !savedVapid) writeFileSync(vapidFile, JSON.stringify(vapid));

const app = createApp({ db, limits: { activatePerMin: 100_000 }, push: { sender: fakePush ?? createWebPushSender(vapid), publicKey: vapid.publicKey, windowMs: Number(process.env.PUSH_WINDOW_MS ?? 10_000) } });
if (dataDir && !existing && process.env.DEMO_HISTORY === "1") {
  const r = await seedDemoHistory(db, app, seed);
  console.log(`Riwayat demo dibuat: ${r.sales} penjualan, ${r.voids} permintaan void.`);
}
if (dataDir) writeFileSync(`${dataDir}/.id`, (await db.query<{ id: string }>("SELECT id FROM tenants LIMIT 1")).rows[0]!.id);

const dev = createDevRoutes(db, seed, { fakePush });
dev.route("/", app);

const port = Number(process.env.PORT ?? 8787);
// Rute /__dev membuat tautan aktivasi tanpa autentikasi: hanya boleh dijangkau dari mesin ini (DEV_HOST=0.0.0.0 bila sengaja dibuka).
serve({ fetch: dev.fetch, port, hostname: process.env.DEV_HOST ?? "127.0.0.1" });
console.log(`API dev (memori) di http://localhost:${port}`);
