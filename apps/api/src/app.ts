import { Hono, type Context, type MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import type { SqlRunner } from "./db/sql";
import { activateDevice, authenticateDevice, type DeviceContext } from "./modules/devices";
import { MockPaymentProvider, type PaymentProvider } from "./payments/provider";
import { processPush } from "./modules/push";
import { buildSnapshot } from "./modules/sync";
import { buildMonthlyReport, buildOwnerReport } from "./modules/reports";
import { createLimiter, rateLimit } from "./lib/rateLimit";
import { newMetrics, recordPush, renderMetrics } from "./lib/metrics";

export interface AppDeps {
  db: SqlRunner;
  payments?: PaymentProvider;
  /** Batas permintaan per menit (bawaan: aktivasi 20 per alamat, perangkat 1200, QRIS 60). Uji dapat memperkecilnya. */
  limits?: { activatePerMin?: number; devicePerMin?: number; qrisPerMin?: number };
  /** Bila diisi, `/ops/metrics` aktif dan menuntut `Authorization: Bearer <token>`. */
  opsToken?: string;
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

  const metrics = newMetrics();
  const lim = deps.limits ?? {};
  const activateLimiter = createLimiter(lim.activatePerMin ?? 20, 60_000);
  const deviceLimiter = createLimiter(lim.devicePerMin ?? 1200, 60_000);
  const qrisLimiter = createLimiter(lim.qrisPerMin ?? 60, 60_000);
  const clientIp = (c: Context) => c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limited = (mw: ReturnType<typeof rateLimit>): MiddlewareHandler => async (c, next) => {
    let hitLimit = true;
    const res = await mw(c, async () => {
      hitLimit = false;
      await next();
    });
    if (hitLimit) metrics.rateLimited++;
    return res;
  };

  app.get("/ops/metrics", (c) => {
    if (!deps.opsToken || c.req.header("Authorization") !== `Bearer ${deps.opsToken}`) return c.json({ error: "unauthorized" }, 401);
    return c.text(renderMetrics(metrics));
  });

  app.post("/devices/activate", limited(rateLimit(activateLimiter, clientIp)), async (c) => {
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
  authed.use("*", limited(rateLimit(deviceLimiter, (c) => (c.get("device") as DeviceContext).deviceId)));
  authed.get("/sync/snapshot", async (c) => c.json(await buildSnapshot(deps.db, c.get("device"))));
  authed.post("/sync/push", async (c) => {
    let r;
    try {
      r = await processPush(deps.db, c.get("device"), await c.req.json().catch(() => null));
    } catch (e) {
      metrics.errors++;
      console.error(JSON.stringify({ evt: "sync.push.error", device: c.get("device").deviceId, message: e instanceof Error ? e.message : String(e) }));
      throw e;
    }
    if (!r.ok) return c.json({ error: "invalid" }, 400);
    recordPush(metrics, r.results);
    const rejected = r.results.filter((x) => x.status === "rejected");
    if (rejected.length) console.warn(JSON.stringify({ evt: "sync.push.rejected", device: c.get("device").deviceId, rejected: rejected.map((x) => x.reason) }));
    return c.json({ results: r.results });
  });
  authed.get("/reports/owner", async (c) => {
    const device = c.get("device");
    if (device.kind !== "owner") return c.json({ error: "forbidden" }, 403);
    return c.json(await buildOwnerReport(deps.db, device));
  });
  authed.get("/reports/monthly", async (c) => c.json(await buildMonthlyReport(deps.db, c.get("device"))));
  authed.post("/payments/qris", limited(rateLimit(qrisLimiter, (c) => (c.get("device") as DeviceContext).deviceId)), async (c) => {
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
