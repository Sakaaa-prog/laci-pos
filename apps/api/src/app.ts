import { Hono } from "hono";
import { cors } from "hono/cors";
import type { SqlRunner } from "./db/sql";
import { activateDevice, authenticateDevice, type DeviceContext } from "./modules/devices";
import { MockPaymentProvider, type PaymentProvider } from "./payments/provider";
import { processPush } from "./modules/push";
import { buildSnapshot } from "./modules/sync";
import { buildOwnerReport } from "./modules/reports";

export interface AppDeps {
  db: SqlRunner;
  payments?: PaymentProvider;
}

type Env = { Variables: { device: DeviceContext } };

export function createApp(deps: AppDeps) {
  const app = new Hono<Env>();
  // Autentikasi memakai token perangkat di header Authorization (bukan cookie), jadi CORS terbuka aman.
  app.use("*", cors({ origin: process.env.CORS_ORIGIN ?? "*", allowHeaders: ["Authorization", "Content-Type"] }));

  app.get("/health", async (c) => {
    try {
      await deps.db.query("SELECT 1");
      return c.json({ status: "ok", db: true });
    } catch {
      return c.json({ status: "degraded", db: false }, 503);
    }
  });

  app.post("/devices/activate", async (c) => {
    const body = await c.req.json().catch(() => null);
    const r = await activateDevice(deps.db, body);
    if (!r.ok) return c.json({ error: r.reason }, r.reason === "invalid" ? 400 : 410);
    return c.json(r.value);
  });

  const authed = new Hono<Env>();
  authed.use("*", async (c, next) => {
    const token = c.req.header("Authorization")?.replace(/^Bearer /, "");
    const device = await authenticateDevice(deps.db, token);
    if (!device) return c.json({ error: "unauthorized" }, 401);
    c.set("device", device);
    await next();
  });
  authed.get("/sync/snapshot", async (c) => c.json(await buildSnapshot(deps.db, c.get("device"))));
  authed.post("/sync/push", async (c) => {
    const r = await processPush(deps.db, c.get("device"), await c.req.json().catch(() => null));
    return r.ok ? c.json({ results: r.results }) : c.json({ error: "invalid" }, 400);
  });
  authed.get("/reports/owner", async (c) => {
    const device = c.get("device");
    if (device.kind !== "owner") return c.json({ error: "forbidden" }, 403);
    return c.json(await buildOwnerReport(deps.db, device));
  });
  authed.post("/payments/qris", async (c) => {
    const device = c.get("device");
    if (device.kind !== "register") return c.json({ error: "forbidden" }, 403);
    const body = (await c.req.json().catch(() => null)) as { amount?: unknown } | null;
    const amount = body?.amount;
    if (typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0) return c.json({ error: "invalid" }, 400);
    return c.json(await (deps.payments ?? new MockPaymentProvider()).createQris({ tenantId: device.tenantId, amount }));
  });
  app.route("/", authed);

  return app;
}
