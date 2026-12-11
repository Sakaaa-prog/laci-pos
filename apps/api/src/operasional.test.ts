import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import type { SqlRunner } from "./db/sql";
import { createShutdown } from "./lib/shutdown";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

let db: Awaited<ReturnType<typeof createTestDb>>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let token: string;

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  seed = await seedKedaiPelita(db);
  const app = createApp({ db });
  const link = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" });
  token = ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: link.token }) })).json()) as { deviceToken: string }).deviceToken;
});
afterAll(() => db.close());

describe("kesehatan: hidup berbeda dari siap", () => {
  it("/health/live selalu 200 tanpa menyentuh basis data; /health/ready 200 saat basis data terjangkau", async () => {
    const broken = { ...db, query: () => Promise.reject(new Error("db mati")) } as unknown as SqlRunner;
    expect((await createApp({ db: broken }).request("/health/live")).status).toBe(200);
    const ok = await createApp({ db }).request("/health/ready");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ status: "ready", db: true });
  });

  it("/health/ready 503 bila basis data tidak terjangkau atau terlalu lambat, dan saat server sedang menutup", async () => {
    const broken = { ...db, query: () => Promise.reject(new Error("db mati")) } as unknown as SqlRunner;
    const r = await createApp({ db: broken }).request("/health/ready");
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ status: "not_ready", db: false });
    const lifecycle = { shuttingDown: false };
    const app = createApp({ db, lifecycle });
    expect((await app.request("/health/ready")).status).toBe(200);
    lifecycle.shuttingDown = true;
    const d = await app.request("/health/ready");
    expect(d.status).toBe(503);
    expect(((await d.json()) as { status: string }).status).toBe("draining");
    expect((await app.request("/health/live")).status).toBe(200); // hidup tetap
  });

  it("/health lama tetap bekerja (Docker, proxy)", async () => {
    expect((await createApp({ db }).request("/health")).status).toBe(200);
  });
});

describe("ID permintaan dan log terstruktur", () => {
  it("membuat ID baru, memakai ID klien yang aman, dan mengganti yang tidak aman", async () => {
    const app = createApp({ db });
    const a = await app.request("/health/live");
    expect(a.headers.get("X-Request-Id")).toMatch(/^[0-9a-f-]{36}$/);
    const b = await app.request("/health/live", { headers: { "X-Request-Id": "uji-klien-12345" } });
    expect(b.headers.get("X-Request-Id")).toBe("uji-klien-12345");
    for (const bad of ["pendek", "a".repeat(100), "ada spasi di sini ok", "<script>alert(1)</script>"]) {
      const r = await app.request("/health/live", { headers: { "X-Request-Id": bad } });
      expect(r.headers.get("X-Request-Id")).not.toBe(bad);
      expect(r.headers.get("X-Request-Id")).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it("satu baris JSON per permintaan: ID, metode, jalur tanpa query, status, durasi; tanpa PIN, token, header, atau isi", async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((s: unknown) => void lines.push(String(s)));
    try {
      const app = createApp({ db, requestLog: true });
      const pin = await app.request("/auth/pin", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-Request-Id": "log-uji-0000001" }, body: JSON.stringify({ userId: seed.users.hendra, pin: "9999" }) });
      await app.request("/sync/pull?since=123&rahasia=abcdef", { headers: { Authorization: `Bearer ${token}` } });
      await app.request("/tidak-ada");
      expect(lines).toHaveLength(3);
      const rows = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
      expect(rows[0]).toMatchObject({ evt: "http.request", id: "log-uji-0000001", method: "POST", path: "/auth/pin", status: pin.status });
      expect(typeof rows[0]!.ms).toBe("number");
      expect(rows[1]).toMatchObject({ method: "GET", path: "/sync/pull" });
      expect(rows[2]).toMatchObject({ path: "/tidak-ada", status: 401 }); // jalur tak dikenal melewati pemeriksaan token lebih dulu
      const all = lines.join("\n");
      expect(all).not.toContain("9999");
      expect(all).not.toContain(token);
      expect(all).not.toContain("rahasia");
      expect(all).not.toContain("Bearer");
      expect(all).not.toContain("pin_hash");
    } finally {
      spy.mockRestore();
    }
  });

  it("tanpa requestLog tidak ada log permintaan; galat 500 tercatat dengan ID permintaan dan tanpa isi", async () => {
    const out: string[] = [];
    const log = vi.spyOn(console, "log").mockImplementation((s: unknown) => void out.push(String(s)));
    const err = vi.spyOn(console, "error").mockImplementation((s: unknown) => void out.push(String(s)));
    try {
      const broken = { ...db, query: () => Promise.reject(new Error("rahasia-internal 9999")), transaction: () => Promise.reject(new Error("rahasia-internal 9999")) } as unknown as SqlRunner;
      const app = createApp({ db: broken });
      await app.request("/health/live");
      expect(out).toEqual([]);
      const res = await app.request("/sync/snapshot", { headers: { Authorization: "Bearer token-uji", "X-Request-Id": "galat-uji-000001" } });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: "server_error" });
      const evt = out.map((l) => { try { return JSON.parse(l) as Record<string, unknown>; } catch { return {}; } }).find((e) => e.evt === "http.error");
      expect(evt).toBeDefined();
      expect(evt!.id).toBe("galat-uji-000001");
      expect(JSON.stringify(evt)).not.toContain("rahasia-internal");
      expect(JSON.stringify(evt)).not.toContain("9999");
      expect(JSON.stringify(evt)).not.toContain("token-uji");
    } finally {
      log.mockRestore();
      err.mockRestore();
    }
  });
});

describe("penutupan server yang rapi", () => {
  const fakeServer = (closeAfterMs: number | null) => {
    const calls: string[] = [];
    return {
      calls,
      close(cb?: (e?: Error) => void) {
        calls.push("close");
        if (closeAfterMs !== null) setTimeout(() => cb?.(), closeAfterMs);
      },
      closeIdleConnections: () => void calls.push("idle"),
      closeAllConnections: () => void calls.push("all"),
    };
  };

  it("menandai draining, menutup server lalu basis data, keluar kode 0; panggilan ganda hanya sekali", async () => {
    const server = fakeServer(20);
    const order: string[] = [];
    const lifecycle = { shuttingDown: false };
    const exit = vi.fn();
    const shutdown = createShutdown({ server, db: { close: async () => void order.push("db") }, lifecycle, exit, log: (o) => void order.push(String(o.evt)) });
    const p1 = shutdown("SIGTERM");
    expect(lifecycle.shuttingDown).toBe(true); // langsung, sebelum server selesai menutup
    const p2 = shutdown("SIGINT");
    expect(p2).toBe(p1);
    await p1;
    expect(order).toEqual(["server.shutdown.start", "db", "server.shutdown.done"]);
    expect(server.calls.filter((c) => c === "close")).toHaveLength(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it("permintaan yang menggantung melewati batas waktu: sambungan dipaksa tutup, basis data tetap ditutup, keluar kode 1", async () => {
    const server = fakeServer(null); // tidak pernah selesai
    const exit = vi.fn();
    const closed = vi.fn(async () => undefined);
    await createShutdown({ server, db: { close: closed }, lifecycle: { shuttingDown: false }, timeoutMs: 30, exit, log: () => undefined })("SIGTERM");
    expect(server.calls).toContain("all");
    expect(closed).toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("galat saat menutup basis data menghasilkan kode 1 tanpa melempar", async () => {
    const exit = vi.fn();
    await createShutdown({ server: fakeServer(0), db: { close: () => Promise.reject(new Error("x")) }, lifecycle: { shuttingDown: false }, exit, log: () => undefined })("SIGTERM");
    expect(exit).toHaveBeenCalledWith(1);
  });
});
