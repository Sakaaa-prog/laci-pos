import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { createPgRunner } from "./db/pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL belum diatur.");
  process.exit(1);
}
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: createApp({ db: createPgRunner(url), opsToken: process.env.OPS_TOKEN }).fetch, port });
console.log(`API Laci berjalan di http://localhost:${port}`);
