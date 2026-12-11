import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { createPgRunner } from "./db/pg";
import { createWebPushSender } from "./modules/notify";
import { createStorage } from "./storage/factory";
import { createShutdown } from "./lib/shutdown";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL belum diatur.");
  process.exit(1);
}
const port = Number(process.env.PORT ?? 8787);
// Notifikasi push aktif hanya bila kunci VAPID lengkap (buat dengan `pnpm --filter @laci/api vapid`; kunci privat jangan masuk repo).
const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv, VAPID_SUBJECT: subject } = process.env;
const push = pub && priv && subject ? { sender: createWebPushSender({ publicKey: pub, privateKey: priv, subject }), publicKey: pub } : undefined;
if (!push) console.warn("Notifikasi push mati: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, dan VAPID_SUBJECT belum diatur lengkap.");
const db = createPgRunner(url);
const lifecycle = { shuttingDown: false };
const app = createApp({ db, opsToken: process.env.OPS_TOKEN, storage: createStorage(process.env), push, requestLog: process.env.LOG_REQUESTS !== "0", lifecycle });
const server = serve({ fetch: app.fetch, port });
console.log(JSON.stringify({ ts: new Date().toISOString(), evt: "server.start", port }));
// Penutupan rapi: SIGTERM (Docker/compose stop) dan SIGINT (Ctrl+C).
const shutdown = createShutdown({ server, db, lifecycle });
for (const sig of ["SIGTERM", "SIGINT"] as const) process.once(sig, () => void shutdown(sig));
