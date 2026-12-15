import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant, type SqlRunner } from "./db/sql";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, pinLogin, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let other: Awaited<ReturnType<typeof seedKedaiPelita>>;
let reg = "";
const activate = async (app: ReturnType<typeof createApp>, token: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })).json()) as { deviceToken: string }).deviceToken;
const ENV = { ...process.env };

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  seed = await seedKedaiPelita(db);
  other = await seedKedaiPelita(db);
  reg = await activate(createApp({ db }), (await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" })).token);
});
afterAll(() => db.close());
afterEach(() => {
  process.env = { ...ENV };
  vi.restoreAllMocks();
});

describe("header keamanan", () => {
  it("semua jawaban membawa nosniff, CSP tertutup, dan referrer none; HSTS hanya di produksi", async () => {
    const app = createApp({ db });
    for (const path of ["/health", "/media/x/y.jpg", "/sync/snapshot"]) {
      const r = await app.request(path);
      expect(r.headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(r.headers.get("content-security-policy"), path).toBe("default-src 'none'; frame-ancestors 'none'");
      expect(r.headers.get("referrer-policy"), path).toBe("no-referrer");
      expect(r.headers.get("strict-transport-security"), path).toBeNull();
    }
    process.env.NODE_ENV = "production";
    expect((await createApp({ db }).request("/health")).headers.get("strict-transport-security")).toMatch(/max-age=31536000/);
  });
});

describe("CORS", () => {
  const preflight = (app: ReturnType<typeof createApp>, origin: string) => app.request("/sync/snapshot", { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" } });
  it("produksi: hanya asal yang didaftarkan; tanpa daftar tidak ada asal yang diizinkan", async () => {
    process.env.NODE_ENV = "production";
    process.env.CORS_ORIGIN = "https://laci.contoh.id, https://owner.contoh.id";
    const app = createApp({ db });
    expect((await preflight(app, "https://laci.contoh.id")).headers.get("access-control-allow-origin")).toBe("https://laci.contoh.id");
    expect((await preflight(app, "https://owner.contoh.id")).headers.get("access-control-allow-origin")).toBe("https://owner.contoh.id");
    expect((await preflight(app, "https://jahat.example")).headers.get("access-control-allow-origin") ?? "").toBe("");
    delete process.env.CORS_ORIGIN;
    expect((await preflight(createApp({ db }), "https://laci.contoh.id")).headers.get("access-control-allow-origin") ?? "").toBe("");
  });
  it("pengembangan: terbuka bila CORS_ORIGIN kosong", async () => {
    delete process.env.CORS_ORIGIN;
    process.env.NODE_ENV = "development";
    expect((await preflight(createApp({ db }), "http://localhost:5173")).headers.get("access-control-allow-origin")).toBe("*");
  });
});

describe("batas ukuran dan galat", () => {
  it("isi permintaan di atas 3 MB ditolak 413", async () => {
    const app = createApp({ db });
    const big = "x".repeat(3 * 1024 * 1024 + 10);
    const r = await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${reg}`, "Content-Type": "application/json" }, body: big });
    expect(r.status).toBe(413);
    expect(await r.json()).toEqual({ error: "payload_too_large" });
  });
  it("galat tak terduga dijawab generik dan log tidak memuat isi permintaan, PIN, atau token", async () => {
    const logs: string[] = [];
    for (const k of ["log", "warn", "error"] as const) vi.spyOn(console, k).mockImplementation((...a) => void logs.push(a.map(String).join(" ")));
    const broken: SqlRunner = { ...db, query: async () => { throw new Error("db rusak: rahasia-sql"); }, transaction: async () => { throw new Error("db rusak"); } } as SqlRunner;
    const r = await createApp({ db: broken }).request("/sync/snapshot", { headers: { Authorization: "Bearer token-rahasia-123" } });
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: "server_error" });
    const all = logs.join("\n");
    expect(all).toContain("http.error");
    expect(all).not.toMatch(/token-rahasia-123|rahasia-sql/);
  });
  it("alur PIN, tambah pengguna, dan atur ulang PIN tidak menulis PIN, hash, atau token ke log", async () => {
    const logs: string[] = [];
    for (const k of ["log", "warn", "error", "info"] as const) vi.spyOn(console, k).mockImplementation((...a) => void logs.push(a.map(String).join(" ")));
    const app = createApp({ db });
    await pinLogin(app, reg, seed.users.dimas, "0000"); // salah
    const tok = await userToken(app, reg, seed.users.hendra, "9999");
    const res = await app.request("/users", { method: "POST", headers: { Authorization: `Bearer ${reg}`, [AUTH]: tok, "Content-Type": "application/json" }, body: JSON.stringify({ name: "Uji Log", schedule: { kind: "pagi" }, pin: "2468" }) });
    expect(res.status).toBe(200);
    const all = logs.join("\n");
    for (const secret of ["2468", "9999", tok, "argon2", "pin_hash", "pin_secret"]) expect(all).not.toContain(secret);
    expect(JSON.stringify(await res.clone().json())).not.toMatch(/"2468"|argon2|pin_secret/);
  });
});

describe("pembatasan laju tindakan tulis pemilik", () => {
  it("melewati batas per menit dijawab 429 dengan Retry-After; bacaan tidak terkena", async () => {
    const app = createApp({ db, limits: { ownerWritePerMin: 2 } });
    const tok = await userToken(app, reg, seed.users.hendra, "9999");
    const post = (n: number) => app.request("/users", { method: "POST", headers: { Authorization: `Bearer ${reg}`, [AUTH]: tok, "Content-Type": "application/json" }, body: JSON.stringify({ name: `Laju ${n}`, schedule: { kind: "pagi" }, pin: "2468" }) });
    expect((await post(1)).status).toBe(200);
    expect((await post(2)).status).toBe(200);
    const third = await post(3);
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toBeTruthy();
    expect((await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${reg}` } })).status).toBe(200);
  });
});

describe("otorisasi per rute (tanpa bukti PIN atau peran salah)", () => {
  it("rute pemilik menolak token kasir dan permintaan tanpa bukti; peran tidak bisa dipalsukan lewat isi permintaan", async () => {
    const app = createApp({ db });
    const cashier = await userToken(app, reg, seed.users.dimas, "1111");
    const call = (method: string, path: string, auth: string | null, body?: unknown) => app.request(path, { method, headers: { Authorization: `Bearer ${reg}`, ...(auth ? { [AUTH]: auth } : {}), "Content-Type": "application/json" }, body: body && method !== "GET" ? JSON.stringify(body) : undefined });
    for (const [m, p] of [["POST", "/users"], ["PUT", `/users/${seed.users.dimas}`], ["POST", `/users/${seed.users.dimas}/unlock`], ["GET", "/menu"], ["POST", "/menu"], ["POST", "/void/decide"], ["GET", "/reports/monthly"]] as const) {
      expect((await call(m, p, null, {})).status, `${m} ${p} tanpa bukti`).toBe(401);
      expect((await call(m, p, cashier, { role: "owner", name: "x" })).status, `${m} ${p} kasir`).toBe(403);
    }
    expect((await call("GET", "/push/key", cashier)).status).toBe(404); // push mati: tidak membocorkan apa pun
  });
});

describe("isolasi tenant (RLS)", () => {
  it("tenant lain tidak melihat atau mengubah baris pengguna, audit, token, dan jadwal", async () => {
    for (const table of ["users", "audit_log", "auth_tokens", "work_schedules", "user_outlets", "shifts", "transactions", "push_subscriptions"]) {
      const mine = await withTenant(db, seed.tenantId, async (tx) => (await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE tenant_id <> $1`, [seed.tenantId])).rows[0]!.n);
      expect(mine, `${table}: baris tenant lain terlihat`).toBe(0);
    }
    const hit = await withTenant(db, seed.tenantId, async (tx) => (await tx.query("UPDATE users SET name = 'diretas' WHERE id = $1 RETURNING id", [other.users.dimas])).rows.length);
    expect(hit).toBe(0);
    const row = (await db.query<{ name: string }>("SELECT name FROM users WHERE id = $1", [other.users.dimas])).rows[0];
    expect(row?.name).toBe("Dimas Pratama");
    // INSERT lintas tenant ditolak oleh WITH CHECK
    await expect(withTenant(db, seed.tenantId, (tx) => tx.query("INSERT INTO audit_log (id, tenant_id, actor_name, action, at) VALUES (gen_random_uuid(), $1, 'x', 'login', now())", [other.tenantId]))).rejects.toThrow();
  });
});

describe("log audit hanya-tambah di tingkat basis data", () => {
  const insert = (tx: SqlRunner, id: string) => tx.query("INSERT INTO audit_log (id, tenant_id, actor_name, action, at) VALUES ($1, $2, 'Uji', 'login', now())", [id, seed.tenantId]);
  it("peran aplikasi dapat menambah tetapi tidak dapat UPDATE, DELETE, atau TRUNCATE (hak dicabut)", async () => {
    const id = crypto.randomUUID();
    await withTenant(db, seed.tenantId, (tx) => insert(tx, id));
    await expect(withTenant(db, seed.tenantId, (tx) => tx.query("UPDATE audit_log SET action = 'x' WHERE id = $1", [id]))).rejects.toThrow(/permission denied/i);
    await expect(withTenant(db, seed.tenantId, (tx) => tx.query("DELETE FROM audit_log WHERE id = $1", [id]))).rejects.toThrow(/permission denied/i);
    await expect(withTenant(db, seed.tenantId, (tx) => tx.query("TRUNCATE audit_log"))).rejects.toThrow(/permission denied/i);
  });
  it("pemilik skema pun ditolak oleh pemicu untuk UPDATE, DELETE, dan TRUNCATE", async () => {
    const id = crypto.randomUUID();
    await insert(db, id);
    await expect(db.query("UPDATE audit_log SET action = 'x' WHERE id = $1", [id])).rejects.toThrow(/hanya-tambah/);
    await expect(db.query("DELETE FROM audit_log WHERE id = $1", [id])).rejects.toThrow(/hanya-tambah/);
    await expect(db.query("TRUNCATE audit_log")).rejects.toThrow(/hanya-tambah/);
  });
});
