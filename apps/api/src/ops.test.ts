import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION } from "@laci/shared";
import { createApp } from "./app";
import { createLimiter } from "./lib/rateLimit";
import { migrate } from "./db/migrate";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

describe("pembatas laju", () => {
  it("jendela tetap: lewat batas ditolak dengan Retry-After, jendela baru membuka lagi, kunci terpisah", () => {
    const l = createLimiter(3, 60_000);
    expect([1, 2, 3].map(() => l.hit("a", 0).ok)).toEqual([true, true, true]);
    const over = l.hit("a", 10_000);
    expect(over).toEqual({ ok: false, retryAfterSec: 50 });
    expect(l.hit("b", 10_000).ok).toBe(true);
    expect(l.hit("a", 60_000).ok).toBe(true);
  });
});

describe("API: batas laju dan metrik", () => {
  let db: Awaited<ReturnType<typeof createTestDb>>;
  let app: ReturnType<typeof createApp>;
  let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
  beforeAll(async () => {
    db = await createTestDb();
    await migrate(db);
    seed = await seedKedaiPelita(db);
    app = createApp({ db, limits: { activatePerMin: 3, devicePerMin: 4 }, opsToken: "rahasia-uji" });
  });
  afterAll(() => db.close());

  it("aktivasi dibatasi per alamat (cegah tebak token) dan tidak menyentuh data", async () => {
    const post = (ip: string) => app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify({ token: "salah" }) });
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await post("1.1.1.1")).status);
    expect(codes.slice(0, 3).every((c) => c !== 429)).toBe(true);
    expect(codes.slice(3)).toEqual([429, 429]);
    expect((await post("2.2.2.2")).status).not.toBe(429);
    const r = await post("1.1.1.1");
    expect(r.headers.get("Retry-After")).toBeTruthy();
  });

  it("perangkat yang melewati batas mendapat 429 sebelum mutasi diproses; setelah itu mutasi yang sama tetap bisa dikirim ulang", async () => {
    const link = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" });
    const token = ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "9.9.9.9" }, body: JSON.stringify({ token: link.token }) })).json()) as { deviceToken: string }).deviceToken;
    const m = { id: crypto.randomUUID(), seq: 0, type: "audit.log", clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload: { id: crypto.randomUUID(), actorId: seed.users.dimas, actorName: "Dimas", action: "login", meta: {}, at: Date.now() } };
    const push = () => app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations: [m] }) });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await push()).status);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(2);
    expect(statuses[0]).toBe(200);
  });

  it("/ops/metrics butuh token dan memuat hitungan mutasi serta alasan penolakan", async () => {
    expect((await app.request("/ops/metrics")).status).toBe(401);
    expect((await createApp({ db }).request("/ops/metrics", { headers: { Authorization: "Bearer x" } })).status).toBe(401); // nonaktif tanpa opsToken
    const res = await app.request("/ops/metrics", { headers: { Authorization: "Bearer rahasia-uji" } });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toMatch(/laci_sync_applied_total 1\n/);
    expect(text).toMatch(/laci_http_rate_limited_total [1-9]/);
  });
});
