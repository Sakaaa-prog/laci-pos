import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { SqlRunner } from "./db/sql";
import { activateDevice, authenticateDevice, type DeviceContext } from "./modules/devices";
import { MockPaymentProvider, type PaymentProvider } from "./payments/provider";
import { processPush } from "./modules/push";
import { buildSnapshot } from "./modules/sync";
import { buildMonthlyReport, buildOwnerReport } from "./modules/reports";
import { pullChanges } from "./modules/pull";
import { authenticateUser, revokeToken, verifyUserPin, type AuthUser } from "./modules/auth";
import { decideVoid, VoidError } from "./modules/void";
import { listMenu, MenuError, saveMenu } from "./modules/menu";
import { createCashier, unlockUser, updateUser, UserError } from "./modules/users";
import { MemoryObjectStorage, type ObjectStorage } from "./storage/objectStorage";
import { AUTH_HEADER, pinLoginRequestSchema, pushSubscribeRequestSchema } from "@laci/shared";
import { createLimiter, rateLimit } from "./lib/rateLimit";
import { newMetrics, recordPush, renderMetrics } from "./lib/metrics";
import { createNotifier, PushError, removeSubscription, saveSubscription, type PushSender } from "./modules/notify";

export interface AppDeps {
  db: SqlRunner;
  payments?: PaymentProvider;
  /** Penyimpanan objek untuk foto menu (bawaan: memori; server nyata memakai folder lokal atau S3). */
  storage?: ObjectStorage;
  /** Batas permintaan per menit (bawaan: aktivasi 20 per alamat, perangkat 1200, QRIS 60). Uji dapat memperkecilnya. */
  limits?: { activatePerMin?: number; devicePerMin?: number; qrisPerMin?: number; pinPerMin?: number; ownerWritePerMin?: number };
  /** Notifikasi push void baru ke HP pemilik/manajer. Tanpa ini fitur mati (rute /push menjawab 404). */
  push?: { sender: PushSender; publicKey: string; /** Jendela anti-banjir per gerai (bawaan 10 dtk). */ windowMs?: number };
  /** Bila diisi, `/ops/metrics` aktif dan menuntut `Authorization: Bearer <token>`. */
  opsToken?: string;
}

type Env = { Variables: { device: DeviceContext } };

export function createApp(deps: AppDeps) {
  const app = new Hono<Env>();
  // Header keamanan untuk semua jawaban API (JSON dan gambar). CSP menutup apa pun yang mungkin dirender dari jawaban.
  app.use("*", async (c, next) => {
    await next();
    c.res.headers.set("X-Content-Type-Options", "nosniff");
    c.res.headers.set("Referrer-Policy", "no-referrer");
    c.res.headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    if (process.env.NODE_ENV === "production") c.res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  });
  // Autentikasi memakai token perangkat di header Authorization (bukan cookie). CORS: di produksi hanya asal yang diizinkan
  // (CORS_ORIGIN, dipisah koma); tanpa itu tidak ada asal lain yang diizinkan (PWA satu domain lewat proxy tidak butuh CORS).
  // Di luar produksi bawaannya terbuka untuk memudahkan pengembangan.
  const allowed = (process.env.CORS_ORIGIN ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  const devOpen = process.env.NODE_ENV !== "production" && allowed.length === 0;
  app.use("*", cors({ origin: (origin) => (devOpen ? "*" : allowed.includes(origin) ? origin : ""), allowHeaders: ["Authorization", "Content-Type", AUTH_HEADER] }));
  // Batas ukuran isi permintaan (foto menu maksimal 2 MB ditambah selubung formulir; mutasi sinkron jauh lebih kecil).
  app.use("*", bodyLimit({ maxSize: 3 * 1024 * 1024, onError: (c) => c.json({ error: "payload_too_large" }, 413) }));
  // Galat tak terduga: catat tanpa isi permintaan (tidak ada PIN, hash, atau token di log) dan jawab generik.
  app.onError((e, c) => {
    console.error(JSON.stringify({ evt: "http.error", method: c.req.method, path: new URL(c.req.url).pathname, name: e instanceof Error ? e.name : "Error" }));
    return c.json({ error: "server_error" }, 500);
  });

  app.get("/health", async (c) => {
    try {
      await deps.db.query("SELECT 1");
      return c.json({ status: "ok", db: true });
    } catch {
      return c.json({ status: "degraded", db: false }, 503);
    }
  });

  const storage = deps.storage ?? new MemoryObjectStorage();
  // Foto menu: kunci acak yang tak dapat ditebak dan tidak pernah berubah isinya, jadi aman di-cache selamanya (juga oleh service worker).
  app.get("/media/:tenant/:file", async (c) => {
    const { tenant, file } = c.req.param();
    if (!/^[0-9a-f-]{36}$/.test(tenant) || !/^[0-9a-f-]{36}\.(jpg|png)$/.test(file)) return c.json({ error: "not_found" }, 404);
    const obj = await storage.get(`${tenant}/${file}`);
    if (!obj) return c.json({ error: "not_found" }, 404);
    return new Response(obj.bytes as unknown as BodyInit, { headers: { "Content-Type": obj.contentType, "Cache-Control": "public, max-age=31536000, immutable", "Content-Length": String(obj.bytes.length) } });
  });

  const metrics = newMetrics();
  const lim = deps.limits ?? {};
  const activateLimiter = createLimiter(lim.activatePerMin ?? 20, 60_000);
  const deviceLimiter = createLimiter(lim.devicePerMin ?? 1200, 60_000);
  const pinLimiter = createLimiter(lim.pinPerMin ?? 30, 60_000);
  // Tindakan tulis pemilik (pengguna, menu, void, langganan push): lebih ketat daripada batas perangkat umum.
  const ownerWriteLimiter = createLimiter(lim.ownerWritePerMin ?? 120, 60_000);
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
  const ownerWrite = limited(rateLimit(ownerWriteLimiter, (c) => (c.get("device") as DeviceContext).deviceId));
  authed.use("*", async (c, next) => {
    if (!["POST", "PUT", "DELETE"].includes(c.req.method) || !/^\/(users|menu|void\/decide|push\/subscribe)(\/|$)/.test(new URL(c.req.url).pathname)) return next();
    return ownerWrite(c, next);
  });
  authed.get("/sync/snapshot", async (c) => c.json(await buildSnapshot(deps.db, c.get("device"))));
  authed.get("/sync/pull", async (c) => {
    const device = c.get("device");
    if (device.kind !== "register") return c.json({ error: "forbidden" }, 403);
    const since = Number(c.req.query("since") ?? 0);
    if (!Number.isFinite(since) || since < 0) return c.json({ error: "invalid" }, 400);
    return c.json(await pullChanges(deps.db, device, since));
  });
  const notifier = deps.push ? createNotifier(deps.db, deps.push.sender, { windowMs: deps.push.windowMs }) : undefined;
  authed.post("/sync/push", async (c) => {
    let r;
    try {
      r = await processPush(deps.db, c.get("device"), await c.req.json().catch(() => null), notifier);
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
  // Tindakan dan data pemilik: wajib token bukti PIN (hasil POST /auth/pin) dengan peran yang sesuai. Token kasir tidak cukup.
  type Gate = { user: AuthUser; res?: undefined } | { user?: undefined; res: Response };
  const gate = async (c: Context, roles: AuthUser["role"][]): Promise<Gate> => {
    const user = await authenticateUser(deps.db, c.get("device") as DeviceContext, c.req.header(AUTH_HEADER));
    if (!user) return { res: c.json({ error: "session_expired" }, 401) };
    if (!roles.includes(user.role)) return { res: c.json({ error: "forbidden" }, 403) };
    return { user };
  };
  const OWNER_OR_MANAGER: AuthUser["role"][] = ["owner", "manager"];

  authed.post("/auth/pin", limited(rateLimit(pinLimiter, (c) => (c.get("device") as DeviceContext).deviceId)), async (c) => {
    const body = pinLoginRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const r = await verifyUserPin(deps.db, c.get("device"), body.data.userId, body.data.pin);
    if (r.ok) return c.json({ token: r.token, expiresAt: r.expiresAt, user: r.user });
    return r.reason === "locked" ? c.json({ error: "locked", retryAfterSec: r.retryAfterSec }, 423) : c.json({ error: "bad_pin", ...(r.reason === "bad_pin" ? { triesLeft: r.triesLeft } : {}) }, 401);
  });
  authed.post("/auth/logout", async (c) => {
    // Keluar mencabut langganan push perangkat+pengguna ini (notifikasi berhenti sampai masuk dan mengaktifkan lagi).
    const who = await authenticateUser(deps.db, c.get("device"), c.req.header(AUTH_HEADER));
    if (who) await removeSubscription(deps.db, c.get("device"), who);
    await revokeToken(deps.db, c.get("device"), c.req.header(AUTH_HEADER));
    return c.json({ ok: true });
  });
  // Notifikasi push: hanya perangkat pemilik dengan bukti PIN pemilik/manajer.
  authed.get("/push/key", async (c) => {
    if (!deps.push) return c.json({ error: "push_disabled" }, 404);
    if (c.get("device").kind !== "owner") return c.json({ error: "forbidden" }, 403);
    const g = await gate(c, OWNER_OR_MANAGER);
    if (g.res) return g.res;
    return c.json({ publicKey: deps.push.publicKey });
  });
  authed.post("/push/subscribe", async (c) => {
    if (!deps.push) return c.json({ error: "push_disabled" }, 404);
    if (c.get("device").kind !== "owner") return c.json({ error: "forbidden" }, 403);
    const g = await gate(c, OWNER_OR_MANAGER);
    if (g.res) return g.res;
    const body = pushSubscribeRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    try {
      await saveSubscription(deps.db, c.get("device"), g.user, body.data);
    } catch (e) {
      if (e instanceof PushError) return c.json({ error: e.code }, e.status);
      throw e;
    }
    return c.json({ ok: true });
  });
  authed.delete("/push/subscribe", async (c) => {
    if (!deps.push) return c.json({ error: "push_disabled" }, 404);
    const g = await gate(c, OWNER_OR_MANAGER);
    if (g.res) return g.res;
    await removeSubscription(deps.db, c.get("device"), g.user);
    return c.json({ ok: true });
  });
  authed.get("/reports/owner", async (c) => {
    const device = c.get("device");
    if (device.kind !== "owner") return c.json({ error: "forbidden" }, 403);
    const g = await gate(c, OWNER_OR_MANAGER);
    if (g.res) return g.res;
    return c.json(await buildOwnerReport(deps.db, device));
  });
  authed.get("/reports/monthly", async (c) => {
    const g = await gate(c, OWNER_OR_MANAGER);
    if (g.res) return g.res;
    return c.json(await buildMonthlyReport(deps.db, c.get("device")));
  });
  authed.post("/void/decide", async (c) => {
    const g = await gate(c, OWNER_OR_MANAGER);
    if (g.res) return g.res;
    try {
      return c.json(await decideVoid(deps.db, c.get("device"), g.user, await c.req.json().catch(() => null)));
    } catch (e) {
      if (e instanceof VoidError) return c.json({ error: e.code }, e.status);
      throw e;
    }
  });
  // Kelola pengguna: hanya pemilik (bukan manajer) dengan bukti PIN; PIN tidak pernah dikirim balik.
  const userFailure = (c: Context, e: unknown) => {
    if (e instanceof UserError) return c.json({ error: e.code }, e.status);
    throw e;
  };
  authed.post("/users", async (c) => {
    const g = await gate(c, ["owner"]);
    if (g.res) return g.res;
    try {
      return c.json(await createCashier(deps.db, c.get("device"), g.user, await c.req.json().catch(() => null)));
    } catch (e) {
      return userFailure(c, e);
    }
  });
  authed.put("/users/:id", async (c) => {
    const g = await gate(c, ["owner"]);
    if (g.res) return g.res;
    try {
      return c.json(await updateUser(deps.db, c.get("device"), g.user, c.req.param("id"), await c.req.json().catch(() => null)));
    } catch (e) {
      return userFailure(c, e);
    }
  });
  authed.post("/users/:id/unlock", async (c) => {
    const g = await gate(c, ["owner"]);
    if (g.res) return g.res;
    try {
      return c.json(await unlockUser(deps.db, c.get("device"), g.user, c.req.param("id")));
    } catch (e) {
      return userFailure(c, e);
    }
  });
  const menuFailure = (c: Context, e: unknown) => {
    if (e instanceof MenuError) return c.json({ error: e.code, message: e.message }, e.status);
    throw e;
  };
  authed.get("/menu", async (c) => {
    const g = await gate(c, ["owner"]);
    if (g.res) return g.res;
    try {
      return c.json(await listMenu(deps.db, c.get("device"), g.user));
    } catch (e) {
      return menuFailure(c, e);
    }
  });
  authed.post("/menu", async (c) => {
    const g = await gate(c, ["owner"]);
    if (g.res) return g.res;
    if (Number(c.req.header("content-length") ?? 0) > 3 * 1024 * 1024) return c.json({ error: "photo_size" }, 413);
    try {
      const form = await c.req.parseBody().catch(() => null);
      if (!form || typeof form.data !== "string") return c.json({ error: "invalid" }, 400);
      let data: unknown;
      try {
        data = JSON.parse(form.data);
      } catch {
        return c.json({ error: "invalid" }, 400);
      }
      const file = form.photo;
      const photo = file instanceof File && file.size > 0 ? { bytes: new Uint8Array(await file.arrayBuffer()) } : null;
      return c.json(await saveMenu(deps.db, storage, c.get("device"), g.user, data, photo));
    } catch (e) {
      return menuFailure(c, e);
    }
  });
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
