import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { createPgRunner } from "./db/pg";
import { createWebPushSender } from "./modules/notify";
import { LocalObjectStorage } from "./storage/objectStorage";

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
serve({ fetch: createApp({ db: createPgRunner(url), opsToken: process.env.OPS_TOKEN, storage: new LocalObjectStorage(process.env.OBJECT_DIR ?? ".data/objects"), push }).fetch, port });
console.log(`API Laci berjalan di http://localhost:${port}`);
