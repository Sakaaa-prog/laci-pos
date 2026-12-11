import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { snapshotSchema } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { createOutlet, createRegister, createUser, linkDevice, seedKedaiPelita, unlockPin } from "./provisioning";
import { AUTH, pinLogin, userToken } from "./test-auth";
import { createTestDb } from "./test-db";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let dev: string;
let dev2: string;
const activate = async (token: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })).json()) as { deviceToken: string }).deviceToken;
const q = <T>(sql: string, p: unknown[] = []) => withTenant(db, seed.tenantId, async (tx) => (await tx.query<T>(sql, p)).rows);
const menu = (device: string, auth: string | null) => app.request("/menu", { headers: { Authorization: `Bearer ${device}`, ...(auth ? { [AUTH]: auth } : {}) } });

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db, limits: { pinPerMin: 1000 } });
  seed = await seedKedaiPelita(db);
  await db.query("UPDATE tenants SET plan = 'usaha'");
  const reg2 = (await createRegister(db, { tenantId: seed.tenantId, outletId: seed.outletId, name: "Laci 2", code: "L2" })) as string;
  dev = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" })).token);
  dev2 = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: reg2, name: "Tablet 2" })).token);
});
afterAll(() => db.close());

describe("PIN di server", () => {
  it("disimpan sebagai argon2id; hash PBKDF2 pemilik dan manajer tidak dikirim ke perangkat, milik kasir tetap (login offline)", async () => {
    const rows = await q<{ name: string; pin_secret: string; pin_hash: string }>("SELECT name, pin_secret, pin_hash FROM users");
    for (const r of rows) expect(r.pin_secret).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(rows.some((r) => r.pin_secret.includes("9999") || r.pin_hash === r.pin_secret)).toBe(false);
    const snap = snapshotSchema.parse(await (await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${dev}` } })).json());
    for (const u of snap.users) {
      if (u.role === "cashier") expect(u.pinHash.length).toBeGreaterThan(10);
      else expect(u).toMatchObject({ pinHash: "", pinSalt: "" });
    }
  });

  it("PIN benar menerbitkan token; salah ditolak; format tak valid ditolak; tanpa token perangkat 401", async () => {
    const ok = await pinLogin(app, dev, seed.users.hendra, "9999");
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ user: { name: "Hendra Wijaya", role: "owner" } });
    expect(ok.body.token!.length).toBeGreaterThan(30);
    expect((await pinLogin(app, dev, seed.users.hendra, "0000")).status).toBe(401);
    expect((await pinLogin(app, dev, "bukan-uuid", "9999")).status).toBe(400);
    expect((await pinLogin(app, dev, seed.users.hendra, "12")).status).toBe(400);
    expect((await app.request("/auth/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: seed.users.hendra, pin: "9999" }) })).status).toBe(401);
    expect((await pinLogin(app, dev, crypto.randomUUID(), "9999")).status).toBe(401); // pengguna tak dikenal: jawaban sama dengan PIN salah
    expect(await q("SELECT token_hash FROM auth_tokens WHERE token_hash = $1", [ok.body.token])).toHaveLength(0); // hanya hash yang disimpan
  });

  it("lima salah berturut-turut mengunci 5 menit di server (juga untuk PIN benar dan perangkat lain), lalu terbuka sendiri", async () => {
    for (let i = 1; i <= 4; i++) {
      const r = await pinLogin(app, dev, seed.users.rina, "0000");
      expect(r.status).toBe(401);
      expect(r.body).toMatchObject({ error: "bad_pin", triesLeft: 5 - i }); // sisa percobaan dari server untuk lembar PIN pemilik
    }
    const first = await pinLogin(app, dev, seed.users.rina, "0000");
    expect(first.status).toBe(423);
    expect(first.body).toMatchObject({ error: "locked", retryAfterSec: 300 });
    const again = await pinLogin(app, dev, seed.users.rina, "2222");
    expect(again.status).toBe(423);
    expect((again.body as { retryAfterSec: number }).retryAfterSec).toBeGreaterThan(290);
    expect((again.body as { retryAfterSec: number }).retryAfterSec).toBeLessThanOrEqual(300);
    expect((await pinLogin(app, dev2, seed.users.rina, "2222")).status).toBe(423);
    const [u] = await q<{ minutes: number }>("SELECT extract(epoch FROM (locked_until - now())) / 60 AS minutes FROM users WHERE id = $1", [seed.users.rina]);
    expect(Number(u!.minutes)).toBeGreaterThan(4.5);
    expect(Number(u!.minutes)).toBeLessThanOrEqual(5);
    await db.query("UPDATE users SET locked_until = now() - interval '1 second' WHERE id = $1", [seed.users.rina]);
    expect((await pinLogin(app, dev, seed.users.rina, "2222")).status).toBe(200);
  });

  it("salah lalu benar mengatur ulang hitungan; pemilik membuka kunci lewat pin_unlocked_at", async () => {
    for (let i = 0; i < 4; i++) await pinLogin(app, dev, seed.users.dimas, "0000");
    expect((await pinLogin(app, dev, seed.users.dimas, "1111")).status).toBe(200);
    expect((await q<{ pin_failed_count: number }>("SELECT pin_failed_count FROM users WHERE id = $1", [seed.users.dimas]))[0]!.pin_failed_count).toBe(0);
    for (let i = 0; i < 5; i++) await pinLogin(app, dev, seed.users.dimas, "0000");
    expect((await pinLogin(app, dev, seed.users.dimas, "1111")).status).toBe(423);
    await new Promise((r) => setTimeout(r, 20));
    await unlockPin(db, seed.users.dimas);
    expect((await pinLogin(app, dev, seed.users.dimas, "1111")).status).toBe(200);
  });

  it("pengguna lama tanpa hash argon2id ditingkatkan saat PIN pertama kali benar; PIN salah tidak mengubahnya", async () => {
    await db.query("UPDATE users SET pin_secret = NULL WHERE id = $1", [seed.users.hendra]);
    expect((await pinLogin(app, dev, seed.users.hendra, "1234")).status).toBe(401);
    expect((await q("SELECT 1 FROM users WHERE id = $1 AND pin_secret IS NULL", [seed.users.hendra])).length).toBe(1);
    expect((await pinLogin(app, dev, seed.users.hendra, "9999")).status).toBe(200);
    expect((await q<{ pin_secret: string }>("SELECT pin_secret FROM users WHERE id = $1", [seed.users.hendra]))[0]!.pin_secret).toMatch(/^\$argon2id\$/);
  });

  it("pengguna dari gerai lain atau nonaktif tidak bisa membuktikan PIN", async () => {
    const other = await createOutlet(db, { tenantId: seed.tenantId, name: "Antang", code: "ANT", timezone: "Asia/Makassar" });
    const stranger = await createUser(db, { tenantId: seed.tenantId, name: "Orang Antang", role: "owner", pin: "4321", outletIds: [other] });
    expect((await pinLogin(app, dev, stranger, "4321")).status).toBe(401);
    await db.query("UPDATE users SET active = false WHERE id = $1", [seed.users.rina]);
    expect((await pinLogin(app, dev, seed.users.rina, "2222")).status).toBe(401);
    await db.query("UPDATE users SET active = true WHERE id = $1", [seed.users.rina]);
  });
});

describe("token bukti PIN", () => {
  it("terikat pada satu perangkat: token dari perangkat lain ditolak", async () => {
    const t = await userToken(app, dev, seed.users.hendra, "9999");
    expect((await menu(dev, t)).status).toBe(200);
    expect((await menu(dev2, t)).status).toBe(401);
  });

  it("kedaluwarsa, diperpanjang saat dipakai, dibatasi 8 jam, dan dicabut saat keluar", async () => {
    const t = await userToken(app, dev, seed.users.hendra, "9999");
    const hash = async () => (await q<{ token_hash: string }>("SELECT token_hash FROM auth_tokens ORDER BY created_at DESC LIMIT 1"))[0]!.token_hash;
    const h = await hash();
    const exp = async () => Number((await q<{ s: number }>("SELECT extract(epoch FROM (expires_at - now())) AS s FROM auth_tokens WHERE token_hash = $1", [h]))[0]!.s);
    expect(await exp()).toBeGreaterThan(29 * 60);
    expect(await exp()).toBeLessThanOrEqual(30 * 60);
    // geser: dipakai saat tersisa 1 menit → kembali ~30 menit
    await db.query("UPDATE auth_tokens SET expires_at = now() + interval '1 minute' WHERE token_hash = $1", [h]);
    expect((await menu(dev, t)).status).toBe(200);
    expect(await exp()).toBeGreaterThan(29 * 60);
    // kedaluwarsa
    await db.query("UPDATE auth_tokens SET expires_at = now() - interval '1 second' WHERE token_hash = $1", [h]);
    const dead = await menu(dev, t);
    expect(dead.status).toBe(401);
    expect(await dead.json()).toEqual({ error: "session_expired" });
    // batas mutlak 8 jam sejak diterbitkan
    const t2 = await userToken(app, dev, seed.users.hendra, "9999");
    const h2 = await hash();
    await db.query("UPDATE auth_tokens SET created_at = now() - interval '7 hours 59 minutes' WHERE token_hash = $1", [h2]);
    expect((await menu(dev, t2)).status).toBe(200);
    expect(Number((await q<{ s: number }>("SELECT extract(epoch FROM (expires_at - now())) AS s FROM auth_tokens WHERE token_hash = $1", [h2]))[0]!.s)).toBeLessThan(90);
    await db.query("UPDATE auth_tokens SET created_at = now() - interval '8 hours 1 minute' WHERE token_hash = $1", [h2]);
    expect((await menu(dev, t2)).status).toBe(401);
    // keluar mencabut
    const t3 = await userToken(app, dev, seed.users.hendra, "9999");
    const out = await app.request("/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${dev}`, [AUTH]: t3 } });
    expect(out.status).toBe(200);
    expect((await menu(dev, t3)).status).toBe(401);
  });

  it("peran dibaca dari basis data saat dipakai: pemilik yang diturunkan atau dinonaktifkan kehilangan akses seketika", async () => {
    const t = await userToken(app, dev, seed.users.hendra, "9999");
    expect((await menu(dev, t)).status).toBe(200);
    await db.query("UPDATE users SET role = 'cashier' WHERE id = $1", [seed.users.hendra]);
    expect((await menu(dev, t)).status).toBe(403);
    await db.query("UPDATE users SET role = 'owner', active = false WHERE id = $1", [seed.users.hendra]);
    expect((await menu(dev, t)).status).toBe(401);
    await db.query("UPDATE users SET active = true WHERE id = $1", [seed.users.hendra]);
  });

  it("token kasir tidak bisa memakai endpoint pemilik; tanpa token pemilik semuanya ditolak", async () => {
    const cashier = await userToken(app, dev, seed.users.dimas, "1111");
    const owner = await userToken(app, dev, seed.users.hendra, "9999");
    const calls: [string, string, string | null][] = [["GET", "/menu", null], ["POST", "/menu", null], ["POST", "/void/decide", null], ["GET", "/reports/monthly", null]];
    for (const [method, path] of calls) {
      const call = (auth: string | null) => app.request(path, { method, headers: { Authorization: `Bearer ${dev}`, "Content-Type": "application/json", ...(auth ? { [AUTH]: auth } : {}) }, body: method === "POST" ? "{}" : undefined });
      expect((await call(null)).status, `${method} ${path} tanpa token`).toBe(401);
      expect((await call("ngawur")).status, `${method} ${path} token ngawur`).toBe(401);
      expect((await call(cashier)).status, `${method} ${path} token kasir`).toBe(403);
      expect([200, 400, 404], `${method} ${path} token pemilik`).toContain((await call(owner)).status);
    }
  });

  it("manajer boleh memutuskan void dan melihat laporan, tetapi tidak mengelola menu", async () => {
    const mgr = await createUser(db, { tenantId: seed.tenantId, name: "Manajer", role: "manager", pin: "5555", outletIds: [seed.outletId] });
    const t = await userToken(app, dev, mgr, "5555");
    expect((await menu(dev, t)).status).toBe(403);
    expect((await app.request("/reports/monthly", { headers: { Authorization: `Bearer ${dev}`, [AUTH]: t } })).status).toBe(200);
    const d = await app.request("/void/decide", { method: "POST", headers: { Authorization: `Bearer ${dev}`, [AUTH]: t, "Content-Type": "application/json" }, body: JSON.stringify({ requestId: crypto.randomUUID(), decision: "approve", auditId: crypto.randomUUID(), receipt: "#1" }) });
    expect(d.status).toBe(404); // lolos otorisasi; permintaannya saja yang tidak ada
  });
});

describe("pembatasan laju /auth/pin", () => {
  it("melewati batas per perangkat menghasilkan 429 sebelum PIN diperiksa", async () => {
    const limited = createApp({ db, limits: { pinPerMin: 3 } });
    const r = async () => (await limited.request("/auth/pin", { method: "POST", headers: { Authorization: `Bearer ${dev}`, "Content-Type": "application/json" }, body: JSON.stringify({ userId: seed.users.hendra, pin: "0000" }) })).status;
    expect([await r(), await r(), await r()]).toEqual([401, 401, 401]);
    expect(await r()).toBe(429);
  });
});
