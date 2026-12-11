import { Hono } from "hono";
import type { SqlRunner } from "./db/sql";

export interface AppDeps {
  db: SqlRunner;
}

export function createApp(deps: AppDeps) {
  const app = new Hono();

  app.get("/health", async (c) => {
    try {
      await deps.db.query("SELECT 1");
      return c.json({ status: "ok", db: true });
    } catch {
      return c.json({ status: "degraded", db: false }, 503);
    }
  });

  return app;
}
