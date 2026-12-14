import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RECOVERY_ALPHABET, auditText } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, pinLogin, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let seedB: Awaited<ReturnType<typeof seedKedaiPelita>>;
let regDev = "";
let regDevB = "";
const activate = async (token: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })).json()) as { deviceToken: string }).deviceToken;
const q = <T>(sql: string, p: unknown[] = [], tenant = () => seed.tenantId) => withTenant(db, tenant(), async (tx) => (await tx.query<T>(sql, p)).rows);
const post = (path: string, device: string, body: unknown, auth?: string) => app.request(path, { method: "POST", headers: { Authorization: `Bearer ${device}`, "Content-Type": "application/json", ...(auth ? { [AUTH]: auth } : {}) }, body: JSON.stringify(body) });
const recover = (code: string, pin = "2468", pin2 = pin, device = regDev) => post("/recovery/recover", device, { code, pin, pin2 });
const json = async <T = Record<string, unknown>>(r: Response) => (await r.json()) as T;
const makeCode = async (auth: string) => (await json<{ code: string; createdAt: number }>(await post("/recovery/code", regDev, {}, auth))).code;
const WRONG = "AAAA-AAAA-AAAA";
const unlockLockout = () => db.query("UPDATE recovery_lockouts SET locked_until = now() - interval '1 second', failed_count = 0");

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db, limits: { pinPerMin: 100000 } });
  seed = await seedKedaiPelita(db);
  seedB = await seedKedaiPelita(db);
  regDev = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" })).token);
  regDevB = await activate((await linkDevice(db, { tenantId: seedB.tenantId, outletId: seedB.outletId, kind: "register", registerId: seedB.registerId, name: "Tablet B" })).token);
});
afterAll(() => db.close());

describe("membuat kode", () => {
  it("hanya pemilik dengan bukti PIN; kasir dan tanpa bukti ditolak", async () => {
    const cashier = await userToken(app, regDev, seed.users.dimas, "1111");
    expect((await post("/recovery/code", regDev, {})).status).toBe(401);
    expect((await post("/recovery/code", regDev, {}, cashier)).status).toBe(403);
    expect((await app.request("/recovery", { headers: { Authorization: `Bearer ${regDev}`, [AUTH]: cashier } })).status).toBe(403);
    expect(await q("SELECT 1 FROM owner_recovery_codes")).toHaveLength(0);
  });

  it("format XXXX-XXXX-XXXX tanpa karakter ambigu, hanya hash di basis data, audit tanpa kode, status berubah", async () => {
    const owner = await userToken(app, regDev, seed.users.hendra, "9999");
    const st0 = await json<{ createdAt: number | null }>(await app.request("/recovery", { headers: { Authorization: `Bearer ${regDev}`, [AUTH]: owner } }));
    expect(st0.createdAt).toBeNull();
    const res = await post("/recovery/code", regDev, {}, owner);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { code, createdAt } = await json<{ code: string; createdAt: number }>(res);
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect([...code.replace(/-/g, "")].every((c) => RECOVERY_ALPHABET.includes(c))).toBe(true);
    expect(code).not.toMatch(/[01OI]/);
    expect(Math.abs(createdAt - Date.now())).toBeLessThan(60_000);
    const rows = await q<{ code_hash: string }>("SELECT code_hash FROM owner_recovery_codes");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.code_hash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(rows)).not.toContain(code.replace(/-/g, ""));
    const aud = await q<{ action: string; meta: unknown; actor_name: string }>("SELECT action, meta, actor_name FROM audit_log WHERE action LIKE 'recovery_code%'");
    expect(aud.map((a) => auditText(a.action as never, a.meta as never))).toEqual(["Kode pemulihan PIN pemilik dibuat"]);
    expect(JSON.stringify(aud)).not.toContain(code.replace(/-/g, ""));
    const st1 = await json<{ createdAt: number }>(await app.request("/recovery", { headers: { Authorization: `Bearer ${regDev}`, [AUTH]: owner } }));
    expect(st1.createdAt).toBe(createdAt);
  });

  it("kode acak: 40 kode berbeda semua", async () => {
    const owner = await userToken(app, regDev, seed.users.hendra, "9999");
    const set = new Set<string>();
    for (let i = 0; i < 40; i++) set.add(await makeCode(owner));
    expect(set.size).toBe(40);
  });
});

describe("pulihkan PIN", () => {
  it("tanpa kode dibuat: pesan khusus dan tidak dihitung sebagai percobaan", async () => {
    const r = await recover(WRONG, "2468", "2468", regDevB);
    expect(r.status).toBe(400);
    expect(await json(r)).toEqual({ error: "no_code" });
    expect(await q("SELECT coalesce(sum(failed_count), 0)::int AS n FROM recovery_lockouts", [], () => seedB.tenantId)).toEqual([{ n: 0 }]);
  });

  it("kode salah: sisa percobaan 4, 3, 2, 1, lalu kunci 15 menit; kode benar pun ditolak selama kunci; tenant lain tidak terpengaruh", async () => {
    const owner = await userToken(app, regDev, seed.users.hendra, "9999");
    const code = await makeCode(owner);
    for (const left of [4, 3, 2, 1]) {
      const r = await recover(WRONG);
      expect(r.status).toBe(401);
      expect(await json(r)).toEqual({ error: "bad_code", triesLeft: left });
    }
    const fifth = await recover(WRONG);
    expect(fifth.status).toBe(423);
    const b = await json<{ error: string; retryAfterSec: number }>(fifth);
    expect(b.error).toBe("locked");
    expect(b.retryAfterSec).toBe(900);
    const still = await recover(code); // kode benar tidak membuka kunci
    expect(still.status).toBe(423);
    expect((await json<{ retryAfterSec: number }>(still)).retryAfterSec).toBeLessThanOrEqual(900);
    expect(await q("SELECT 1 FROM owner_recovery_codes")).toHaveLength(1);

    // Aplikasi dimulai ulang (instance baru, basis data sama): kunci tetap berlaku karena disimpan di basis data.
    const restarted = createApp({ db, limits: { pinPerMin: 100000 } });
    const again = await restarted.request("/recovery/recover", { method: "POST", headers: { Authorization: `Bearer ${regDev}`, "Content-Type": "application/json" }, body: JSON.stringify({ code, pin: "2468", pin2: "2468" }) });
    expect(again.status).toBe(423);

    // Tenant lain tidak ikut terkunci.
    const ownerB = await userToken(app, regDevB, seedB.users.hendra, "9999");
    const cB = await json<{ code: string }>(await post("/recovery/code", regDevB, {}, ownerB));
    expect((await recover(cB.code, "2468", "2468", regDevB)).status).toBe(200);
  });

  it("kunci terbuka setelah 15 menit dan hitungan mulai dari nol", async () => {
    await unlockLockout();
    const r = await recover(WRONG);
    expect(r.status).toBe(401);
    expect(await json(r)).toEqual({ error: "bad_code", triesLeft: 4 });
  });

  it("kode benar dengan PIN tidak sah: pesan desain, kode tidak terpakai dan percobaan tidak bertambah", async () => {
    await db.query("DELETE FROM recovery_lockouts");
    const owner = await userToken(app, regDev, seed.users.hendra, "9999");
    const code = await makeCode(owner);
    expect(await json(await recover(code, "12", "12"))).toEqual({ error: "pin_length" });
    expect(await json(await recover(code, "2468", "2469"))).toEqual({ error: "pin_mismatch" });
    expect(await json(await recover(code, "1234", "1234"))).toEqual({ error: "pin_weak" });
    expect(await json(await recover(code, "7777", "7777"))).toEqual({ error: "pin_weak" });
    expect(await q("SELECT 1 FROM owner_recovery_codes")).toHaveLength(1);
    expect(await q("SELECT coalesce(sum(failed_count), 0)::int AS n FROM recovery_lockouts")).toEqual([{ n: 0 }]);
    expect((await recover("bukan-kode", "2468", "2468")).status).toBe(401); // bentuk salah dihitung seperti kode salah
  });

  it("sukses: PIN diganti, kode sekali pakai, token lama dicabut, kunci login direset, audit tanpa kode atau PIN", async () => {
    await db.query("DELETE FROM recovery_lockouts");
    const owner = await userToken(app, regDev, seed.users.hendra, "9999");
    const code = await makeCode(owner);
    await pinLogin(app, regDev, seed.users.hendra, "0000"); // satu salah agar penghitung login ada
    const tokenBefore = await userToken(app, regDev, seed.users.hendra, "9999");
    const ok = await recover(code.toLowerCase().replace(/-/g, " "), "2468"); // format dilonggarkan: huruf kecil dan spasi
    expect(ok.status).toBe(200);
    // token lama tidak berlaku lagi
    expect((await post("/recovery/code", regDev, {}, owner)).status).toBe(401);
    expect((await post("/recovery/code", regDev, {}, tokenBefore)).status).toBe(401);
    // PIN lama ditolak, PIN baru diterima
    expect((await pinLogin(app, regDev, seed.users.hendra, "9999")).status).toBe(401);
    const fresh = await pinLogin(app, regDev, seed.users.hendra, "2468");
    expect(fresh.status).toBe(200);
    expect(await q("SELECT 1 FROM auth_tokens WHERE user_id = $1 AND token_hash IS NOT NULL", [seed.users.hendra])).toHaveLength(1); // hanya token baru
    // kode sekali pakai
    const second = await recover(code, "1357");
    expect(second.status).toBe(400);
    expect(await json(second)).toEqual({ error: "no_code" });
    expect(await q("SELECT 1 FROM owner_recovery_codes")).toHaveLength(0);
    // audit
    const aud = await q<{ action: string; actor_name: string; meta: unknown }>("SELECT action, actor_name, meta FROM audit_log WHERE action = 'owner_pin_recover'");
    expect(aud).toHaveLength(1);
    expect(auditText("owner_pin_recover", aud[0]!.meta as never)).toBe("PIN pemilik dipulihkan dengan kode pemulihan");
    expect(aud[0]!.actor_name).toBe("Hendra Wijaya");
    const all = JSON.stringify(await q("SELECT * FROM audit_log"));
    expect(all).not.toContain(code.replace(/-/g, ""));
    expect(all).not.toContain("2468");
  });

  it("pemulihan menghapus kunci login pemilik", async () => {
    await db.query("DELETE FROM recovery_lockouts");
    for (let i = 0; i < 5; i++) await pinLogin(app, regDev, seed.users.hendra, "0000");
    expect((await pinLogin(app, regDev, seed.users.hendra, "2468")).status).toBe(423);
    const owner = await db.query<{ id: string }>("SELECT id FROM users WHERE id = $1", [seed.users.hendra]);
    expect(owner.rows).toHaveLength(1);
    // pemilik tidak bisa membuat kode saat terkunci (tanpa token); gunakan pembuatan lewat penyedia
    const { issueRecoveryCode } = await import("./modules/recovery");
    const issued = await issueRecoveryCode(db, seed.tenantId, { id: seed.users.hendra, name: "Hendra Wijaya" }, { actorId: null, actorName: "Penyedia", deviceId: null });
    expect((await recover(issued.code, "8642")).status).toBe(200);
    expect((await pinLogin(app, regDev, seed.users.hendra, "8642")).status).toBe(200);
  });

  it("membuat kode baru membatalkan kode lama dan mencatat 'dibuat ulang'", async () => {
    await db.query("DELETE FROM recovery_lockouts");
    const owner = await userToken(app, regDev, seed.users.hendra, "8642");
    const oldCode = await makeCode(owner);
    const newCode = await makeCode(owner);
    expect(newCode).not.toBe(oldCode);
    expect(await q("SELECT 1 FROM owner_recovery_codes")).toHaveLength(1);
    const bad = await recover(oldCode, "3579");
    expect(bad.status).toBe(401);
    expect((await recover(newCode, "3579")).status).toBe(200);
    const texts = (await q<{ action: string; meta: unknown }>("SELECT action, meta FROM audit_log WHERE action LIKE 'recovery_code%' ORDER BY at, id")).map((a) => auditText(a.action as never, a.meta as never));
    expect(texts).toContain("Kode pemulihan PIN pemilik dibuat ulang");
  });

  it("perangkat tanpa token sah tidak dapat memulihkan", async () => {
    expect((await app.request("/recovery/recover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: WRONG, pin: "2468", pin2: "2468" }) })).status).toBe(401);
    expect((await recover(WRONG, "2468", "2468", "token-ngawur")).status).toBe(401);
  });
});
