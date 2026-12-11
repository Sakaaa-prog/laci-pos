import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditText, MUTATION_SCHEMA_VERSION, userSaveResponseSchema, verifyPin, type MutationEnvelope, type UserSaveResponse } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { createUser, linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, pinLogin, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let regDev = "";
let ownerDev = "";
let ownerAuth = "";
let managerAuth = "";
let cashierAuth = "";
let seq = 0;
const uid = () => crypto.randomUUID();
const activate = async (token: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })).json()) as { deviceToken: string }).deviceToken;
const q = <T>(sql: string, p: unknown[] = []) => withTenant(db, seed.tenantId, async (tx) => (await tx.query<T>(sql, p)).rows);
const call = (method: string, path: string, device: string, auth: string | null, body?: unknown) =>
  app.request(path, { method, headers: { Authorization: `Bearer ${device}`, "Content-Type": "application/json", ...(auth ? { [AUTH]: auth } : {}) }, body: body ? JSON.stringify(body) : undefined });
const create = async (body: unknown, auth: string | null = ownerAuth) => call("POST", "/users", regDev, auth, body);
const json = async <T = Record<string, unknown>>(r: Response) => (await r.json()) as T;
const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
const push = (mutations: MutationEnvelope[]) => app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${regDev}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
const PAGI = { kind: "pagi" } as const;

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db });
  seed = await seedKedaiPelita(db);
  regDev = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" })).token);
  ownerDev = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "HP" })).token);
  const mgr = await createUser(db, { tenantId: seed.tenantId, name: "Maya Manajer", role: "manager", pin: "5555", outletIds: [seed.outletId] });
  ownerAuth = await userToken(app, regDev, seed.users.hendra, "9999");
  managerAuth = await userToken(app, regDev, mgr, "5555");
  cashierAuth = await userToken(app, regDev, seed.users.dimas, "1111");
});
afterAll(() => db.close());

describe("otorisasi", () => {
  it("hanya pemilik dengan bukti PIN; manajer dan kasir ditolak; tanpa bukti 401", async () => {
    const body = { name: "Sari Dewi", schedule: PAGI, pin: "2468" };
    expect((await create(body, null)).status).toBe(401);
    expect((await create(body, "ngawur")).status).toBe(401);
    expect((await create(body, cashierAuth)).status).toBe(403);
    expect((await create(body, managerAuth)).status).toBe(403);
    expect((await call("PUT", `/users/${seed.users.dimas}`, regDev, managerAuth, { name: "X", schedule: PAGI })).status).toBe(403);
    expect((await call("POST", `/users/${seed.users.dimas}/unlock`, regDev, cashierAuth)).status).toBe(403);
    expect(await q("SELECT 1 FROM users WHERE name = 'Sari Dewi'")).toHaveLength(0);
    expect((await create(body, ownerAuth)).status).toBe(200);
  });
});

describe("tambah pengguna", () => {
  it("PIN di-hash argon2id dan PBKDF2, tidak pernah dikirim balik atau dicatat; masuk ke gerai dengan jadwal; audit tanpa PIN", async () => {
    const r = await create({ name: "  Budi Santoso ", schedule: { kind: "khusus", from: "08:30", to: "16:00" }, pin: "2468" });
    expect(r.status).toBe(200);
    const raw = await r.text();
    expect(raw).not.toMatch(/2468|argon2|pin_secret|"pin"/);
    const res = userSaveResponseSchema.parse(JSON.parse(raw));
    expect(res.user).toMatchObject({ name: "Budi Santoso", role: "cashier", active: true, pinUnlockedAt: null, schedule: { label: "Khusus 08:30–16:00", startMinute: 510, endMinute: 960 } });
    expect(await verifyPin("2468", res.user.pinSalt, res.user.pinHash)).toBe(true); // login offline kasir tetap jalan
    expect(await verifyPin("1357", res.user.pinSalt, res.user.pinHash)).toBe(false);
    const [row] = await q<{ pin_secret: string; pin_hash: string }>("SELECT pin_secret, pin_hash FROM users WHERE id = $1", [res.user.id]);
    expect(row!.pin_secret).toMatch(/^\$argon2id\$/);
    expect(row!.pin_hash).not.toContain("2468");
    expect(await q("SELECT 1 FROM user_outlets WHERE user_id = $1 AND outlet_id = $2", [res.user.id, seed.outletId])).toHaveLength(1);
    expect(res.audit).toMatchObject({ action: "user_create", actorName: "Hendra Wijaya", meta: { name: "Budi Santoso", role: "Kasir", schedule: "Khusus 08:30–16:00" } });
    expect(auditText(res.audit.action, res.audit.meta)).toBe("Pengguna ditambah: Budi Santoso (Kasir, Khusus 08:30–16:00)");
    const [a] = await q<{ meta: unknown; action: string }>("SELECT meta, action FROM audit_log WHERE id = $1", [res.audit.id]);
    expect(JSON.stringify(a)).not.toContain("2468");
    // verifikasi server memakai argon2id: PIN benar masuk, salah ditolak
    expect((await pinLogin(app, regDev, res.user.id, "2468")).status).toBe(200);
    expect((await pinLogin(app, regDev, res.user.id, "1357")).status).toBe(401);
  });

  it("jadwal Pagi dan Siang memakai label tetap; sampai ke snapshot perangkat laci", async () => {
    const siang = userSaveResponseSchema.parse(await json(await create({ name: "Citra Lestari", schedule: { kind: "siang" }, pin: "1357" })));
    expect(siang.user.schedule).toEqual({ label: "Siang 15:00–23:00", startMinute: 900, endMinute: 1380 });
    const snap = await json<{ users: { id: string; name: string; active: boolean; pinHash: string }[] }>(await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${regDev}` } }));
    const mine = snap.users.find((u) => u.id === siang.user.id);
    expect(mine).toMatchObject({ name: "Citra Lestari", active: true });
    expect(mine!.pinHash).toBe(siang.user.pinHash);
    expect(JSON.stringify(snap)).not.toMatch(/argon2|pin_secret/);
  });

  it("validasi: nama, jadwal, jam, dan PIN lemah ditolak dengan kode yang dipetakan ke teks desain", async () => {
    const err = async (body: unknown) => {
      const r = await create(body);
      return { status: r.status, code: (await json<{ error: string }>(r)).error };
    };
    expect(await err({ name: "   ", schedule: PAGI, pin: "2468" })).toEqual({ status: 400, code: "name_required" });
    expect(await err({ name: "Dewi", schedule: { kind: "khusus", from: "7:00", to: "15:00" }, pin: "2468" })).toEqual({ status: 400, code: "time_format" });
    expect(await err({ name: "Dewi", schedule: { kind: "khusus", from: "25:00", to: "26:00" }, pin: "2468" })).toEqual({ status: 400, code: "time_format" });
    expect(await err({ name: "Dewi", schedule: { kind: "khusus", from: "15:00", to: "15:00" }, pin: "2468" })).toEqual({ status: 400, code: "time_order" });
    expect(await err({ name: "Dewi", schedule: { kind: "khusus", from: "15:00", to: "07:00" }, pin: "2468" })).toEqual({ status: 400, code: "time_order" });
    for (const weak of ["1234", "4321", "0000", "7777", "5555"]) expect(await err({ name: "Dewi", schedule: PAGI, pin: weak }), weak).toEqual({ status: 400, code: "pin_weak" });
    for (const bad of ["12", "12345", "abcd", "12a4", ""]) expect(await err({ name: "Dewi", schedule: PAGI, pin: bad }), bad).toEqual({ status: 400, code: "pin_length" });
    expect(await err({ name: "Dewi", pin: "2468" })).toEqual({ status: 400, code: "invalid" }); // jadwal wajib untuk kasir
    expect(await err({ name: "Dimas Pratama", schedule: PAGI, pin: "2468" })).toEqual({ status: 409, code: "name_taken" });
    expect(await err({ name: "dimas PRATAMA", schedule: PAGI, pin: "2468" })).toEqual({ status: 409, code: "name_taken" }); // tanpa membedakan huruf besar
    expect(await q("SELECT 1 FROM users WHERE name = 'Dewi'")).toHaveLength(0);
  });
});

describe("ubah pengguna", () => {
  it("ubah nama, jadwal, dan atur ulang PIN: audit persis desain, PIN lama tidak berlaku, tanpa PIN di audit", async () => {
    const made = userSaveResponseSchema.parse(await json(await create({ name: "Eko Prasetyo", schedule: PAGI, pin: "2468" })));
    const r = await call("PUT", `/users/${made.user.id}`, regDev, ownerAuth, { name: "Eko P. Prasetyo", schedule: { kind: "siang" }, pin: "8642", active: true });
    expect(r.status).toBe(200);
    const res = userSaveResponseSchema.parse(await json(r));
    expect(res.user).toMatchObject({ name: "Eko P. Prasetyo", schedule: { label: "Siang 15:00–23:00" } });
    expect(await verifyPin("8642", res.user.pinSalt, res.user.pinHash)).toBe(true);
    expect(await verifyPin("2468", res.user.pinSalt, res.user.pinHash)).toBe(false);
    expect(auditText(res.audit.action, res.audit.meta)).toBe("Pengguna Eko Prasetyo diubah: nama Eko Prasetyo menjadi Eko P. Prasetyo, jadwal Pagi 07:00–15:00 menjadi Siang 15:00–23:00, PIN diatur ulang");
    expect(JSON.stringify(res.audit)).not.toMatch(/8642|2468/);
    expect((await pinLogin(app, regDev, made.user.id, "2468")).status).toBe(401);
    expect((await pinLogin(app, regDev, made.user.id, "8642")).status).toBe(200);
  });

  it("tanpa PIN baru, PIN lama tetap; tanpa perubahan tercatat 'tanpa perubahan'; PIN lemah saat reset ditolak", async () => {
    const made = userSaveResponseSchema.parse(await json(await create({ name: "Fajar Nugroho", schedule: PAGI, pin: "2468" })));
    const res = userSaveResponseSchema.parse(await json(await call("PUT", `/users/${made.user.id}`, regDev, ownerAuth, { name: "Fajar Nugroho", schedule: PAGI })));
    expect(res.user.pinHash).toBe(made.user.pinHash);
    expect(auditText(res.audit.action, res.audit.meta)).toBe("Pengguna Fajar Nugroho diubah: tanpa perubahan");
    const weak = await call("PUT", `/users/${made.user.id}`, regDev, ownerAuth, { name: "Fajar Nugroho", schedule: PAGI, pin: "1234" });
    expect(weak.status).toBe(400);
    expect((await pinLogin(app, regDev, made.user.id, "2468")).status).toBe(200);
  });

  it("nama tidak boleh sama dengan pengguna lain (juga yang nonaktif), tetapi boleh tetap sama dengan miliknya", async () => {
    const a = userSaveResponseSchema.parse(await json(await create({ name: "Gita Ayu", schedule: PAGI, pin: "2468" })));
    const b = userSaveResponseSchema.parse(await json(await create({ name: "Hadi Wirawan", schedule: PAGI, pin: "2468" })));
    expect((await call("PUT", `/users/${b.user.id}`, regDev, ownerAuth, { name: "gita ayu", schedule: PAGI, active: false })).status).toBe(409);
    expect((await call("PUT", `/users/${a.user.id}`, regDev, ownerAuth, { name: "Gita Ayu", schedule: PAGI, active: false })).status).toBe(200);
    expect((await call("PUT", `/users/${b.user.id}`, regDev, ownerAuth, { name: "Gita Ayu", schedule: PAGI })).status).toBe(409); // nonaktif tetap memakai nama
  });

  it("nonaktifkan: ditolak saat shift berjalan; setelah ditutup berhasil, tidak bisa masuk, tidak dihapus; aktifkan kembali", async () => {
    const made = userSaveResponseSchema.parse(await json(await create({ name: "Indra Kusuma", schedule: PAGI, pin: "2468" })));
    const shiftId = uid();
    await push([mut("shift.open", { shiftId, registerId: seed.registerId, cashierId: made.user.id, cashierName: "Indra Kusuma", label: "Pagi", openedAt: Date.now(), openingCash: 0 })]);
    const off = await call("PUT", `/users/${made.user.id}`, regDev, ownerAuth, { name: "Indra Kusuma", schedule: PAGI, active: false });
    expect(off.status).toBe(409);
    expect((await json<{ error: string }>(off)).error).toBe("shift_open");
    expect((await q<{ active: boolean }>("SELECT active FROM users WHERE id = $1", [made.user.id]))[0]!.active).toBe(true);
    await push([mut("shift.close", { shiftId, registerId: seed.registerId, closedAt: Date.now(), countedCash: 0, expectedCash: 0 })]);
    const ok = userSaveResponseSchema.parse(await json(await call("PUT", `/users/${made.user.id}`, regDev, ownerAuth, { name: "Indra Kusuma", schedule: PAGI, active: false })));
    expect(ok.user.active).toBe(false);
    expect(auditText(ok.audit.action, ok.audit.meta)).toBe("Pengguna Indra Kusuma diubah: dinonaktifkan");
    expect((await pinLogin(app, regDev, made.user.id, "2468")).status).toBe(401); // tidak bisa masuk
    expect(await q("SELECT 1 FROM users WHERE id = $1", [made.user.id])).toHaveLength(1); // tidak dihapus
    const snap = await json<{ users: { id: string; active: boolean }[] }>(await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${regDev}` } }));
    expect(snap.users.find((u) => u.id === made.user.id)!.active).toBe(false); // sampai ke perangkat lewat snapshot
    const back = userSaveResponseSchema.parse(await json(await call("PUT", `/users/${made.user.id}`, regDev, ownerAuth, { name: "Indra Kusuma", schedule: PAGI, active: true })));
    expect(auditText(back.audit.action, back.audit.meta)).toBe("Pengguna Indra Kusuma diubah: diaktifkan kembali");
    expect((await pinLogin(app, regDev, made.user.id, "2468")).status).toBe(200);
  });

  it("pemilik: boleh ganti nama dan atur ulang PIN, tidak punya jadwal, tidak dapat dinonaktifkan", async () => {
    const off = await call("PUT", `/users/${seed.users.hendra}`, regDev, ownerAuth, { name: "Hendra Wijaya", active: false });
    expect(off.status).toBe(400);
    expect((await q<{ active: boolean }>("SELECT active FROM users WHERE id = $1", [seed.users.hendra]))[0]!.active).toBe(true);
    const res = userSaveResponseSchema.parse(await json(await call("PUT", `/users/${seed.users.hendra}`, regDev, ownerAuth, { name: "Hendra Wijaya", pin: "9753" })));
    expect(res.user).toMatchObject({ role: "owner", active: true, schedule: null, pinHash: "", pinSalt: "" }); // hash pemilik tidak dikirim ke perangkat
    expect((await pinLogin(app, regDev, seed.users.hendra, "9753")).status).toBe(200); // PIN pemilik baru berlaku
    expect((await call("PUT", `/users/${uid()}`, regDev, ownerAuth, { name: "X", schedule: PAGI })).status).toBe(404);
    expect((await call("PUT", "/users/bukan-uuid", regDev, ownerAuth, { name: "X", schedule: PAGI })).status).toBe(404);
  });
});

describe("buka kunci PIN", () => {
  it("menandai waktu buka kunci untuk perangkat dan mencatat audit; juga membersihkan kunci server", async () => {
    // kunci server pemilik/manajer
    for (let i = 0; i < 5; i++) await pinLogin(app, regDev, seed.users.rina, "0000");
    expect((await pinLogin(app, regDev, seed.users.rina, "2222")).status).toBe(423);
    const before = Date.now();
    const res = userSaveResponseSchema.parse(await json(await call("POST", `/users/${seed.users.rina}/unlock`, regDev, ownerAuth)));
    expect(res.user.pinUnlockedAt).toBeGreaterThanOrEqual(before - 2000);
    expect(auditText(res.audit.action, res.audit.meta)).toBe("PIN Rina Lestari dibuka kuncinya");
    expect((await pinLogin(app, regDev, seed.users.rina, "2222")).status).toBe(200);
    const snap = await json<{ users: { id: string; pinUnlockedAt: number | null }[] }>(await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${regDev}` } }));
    expect(snap.users.find((u) => u.id === seed.users.rina)!.pinUnlockedAt).toBe(res.user.pinUnlockedAt);
    expect(Math.abs((snap as unknown as { serverNow: number }).serverNow - Date.now())).toBeLessThan(10_000); // jam server untuk membandingkan kunci lokal
    expect((await call("POST", `/users/${uid()}/unlock`, regDev, ownerAuth)).status).toBe(404);
  });
});

describe("tenant lain", () => {
  it("pemilik tenant lain tidak dapat mengubah atau membuka kunci pengguna tenant ini", async () => {
    const other = await seedKedaiPelita(db);
    const oDev = await activate((await linkDevice(db, { tenantId: other.tenantId, outletId: other.outletId, kind: "register", registerId: other.registerId, name: "Tablet lain" })).token);
    const oAuth = await userToken(app, oDev, other.users.hendra, "9999");
    expect((await call("PUT", `/users/${seed.users.dimas}`, oDev, oAuth, { name: "Diretas", schedule: PAGI })).status).toBe(404);
    expect((await call("POST", `/users/${seed.users.dimas}/unlock`, oDev, oAuth)).status).toBe(404);
    expect((await q<{ name: string }>("SELECT name FROM users WHERE id = $1", [seed.users.dimas]))[0]!.name).toBe("Dimas Pratama");
  });
});

void ownerDev;
void (null as UserSaveResponse | null);
