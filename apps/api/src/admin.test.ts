import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { runCommand } from "./cli/commands";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { createCustomer, listTenants, randomPin, resetOwnerPin, setTenantStatus } from "./provisioning/admin";
import { createTestDb } from "./test-db";
import { AUTH, pinLogin } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db, limits: { pinPerMin: 100000 } });
});
afterAll(() => db.close());

const activate = async (token: string) => {
  const r = await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
  return { status: r.status, token: ((await r.json()) as { deviceToken?: string }).deviceToken ?? "" };
};
const tq = <T>(tenant: string, sql: string, p: unknown[] = []) => withTenant(db, tenant, async (tx) => (await tx.query<T>(sql, p)).rows);

describe("pelanggan baru (tenant:create)", () => {
  it("membuat gerai, laci, pemilik, kode pemulihan, dan tautan aktivasi sekali pakai; tanpa paket", async () => {
    const c = await createCustomer(db, { name: "Kopi Tetangga", ownerName: "Budi Hartono", ownerPin: "2468" });
    expect(c.ownerPin).toBe("2468");
    expect(c.recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(c.activation.token.length).toBeGreaterThan(20);
    // tautan aktivasi HP pemilik: sekali pakai
    const first = await activate(c.activation.token);
    expect(first.status).toBe(200);
    expect((await activate(c.activation.token)).status).toBe(410);
    // PIN awal berlaku di server
    const login = await pinLogin(app, first.token, c.ownerId, "2468");
    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({ name: "Budi Hartono", role: "owner" });
    // status kode pemulihan: sudah dibuat, hanya hash tersimpan
    const st = await app.request("/recovery", { headers: { Authorization: `Bearer ${first.token}`, [AUTH]: login.body.token! } });
    expect(((await st.json()) as { createdAt: number | null }).createdAt).not.toBeNull();
    const [row] = await tq<{ code_hash: string }>(c.tenantId, "SELECT code_hash FROM owner_recovery_codes");
    expect(row!.code_hash).not.toContain(c.recoveryCode.replace(/-/g, ""));
    // tidak ada kolom paket
    expect((await db.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'plan'")).rows).toHaveLength(0);
    // kode pemulihan pertama langsung berfungsi lewat perangkat gerai
    const tablet = await db.query<{ id: string }>("SELECT id FROM outlets WHERE tenant_id = $1", [c.tenantId]);
    const { linkDevice } = await import("./provisioning");
    const reg = await activate((await linkDevice(db, { tenantId: c.tenantId, outletId: tablet.rows[0]!.id, kind: "register", registerId: c.registerId, name: "Tablet" })).token);
    const rec = await app.request("/recovery/recover", { method: "POST", headers: { Authorization: `Bearer ${reg.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ code: c.recoveryCode, pin: "1357", pin2: "1357" }) });
    expect(rec.status).toBe(200);
  });

  it("PIN lemah atau salah format ditolak; PIN acak tidak lemah; nama wajib", async () => {
    await expect(createCustomer(db, { name: "X", ownerName: "Y", ownerPin: "1234" })).rejects.toThrow(/terlalu mudah/);
    await expect(createCustomer(db, { name: "X", ownerName: "Y", ownerPin: "12" })).rejects.toThrow(/4 digit/);
    await expect(createCustomer(db, { name: " ", ownerName: "Y" })).rejects.toThrow(/Nama pelanggan/);
    for (let i = 0; i < 200; i++) expect(randomPin()).toMatch(/^\d{4}$/);
    const c = await createCustomer(db, { name: "PIN Acak", ownerName: "Sari" });
    expect(c.ownerPin).toMatch(/^\d{4}$/);
  });
});

describe("daftar dan nonaktifkan", () => {
  it("daftar menampilkan status; nonaktif menolak perangkatnya sampai diaktifkan lagi, data utuh", async () => {
    const c = await createCustomer(db, { name: "Toko Nonaktif", ownerName: "Rudi", ownerPin: "5791" });
    const dev = await activate(c.activation.token);
    expect((await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${dev.token}` } })).status).toBe(200);
    await setTenantStatus(db, c.tenantId, "suspended");
    expect((await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${dev.token}` } })).status).toBe(401);
    expect((await listTenants(db)).find((t) => t.id === c.tenantId)).toMatchObject({ name: "Toko Nonaktif", status: "suspended", activeDevices: 1, users: 1 });
    await setTenantStatus(db, c.tenantId, "active");
    expect((await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${dev.token}` } })).status).toBe(200);
    await expect(setTenantStatus(db, "00000000-0000-4000-8000-000000000000", "active")).rejects.toThrow(/tidak ditemukan/);
  });
});

describe("atur ulang PIN pemilik oleh penyedia", () => {
  it("wajib --konfirmasi-verifikasi; efek: PIN baru, kode lama dan token dicabut, kunci direset, audit tanpa PIN", async () => {
    const c = await createCustomer(db, { name: "Warung Lupa", ownerName: "Dewi", ownerPin: "2468" });
    const dev = await activate(c.activation.token);
    const before = await pinLogin(app, dev.token, c.ownerId, "2468");
    for (let i = 0; i < 5; i++) await pinLogin(app, dev.token, c.ownerId, "0000"); // kunci login 5 menit
    expect((await pinLogin(app, dev.token, c.ownerId, "2468")).status).toBe(423);

    await expect(resetOwnerPin(db, { tenantId: c.tenantId, pin: "8642", confirmedIdentity: false })).rejects.toThrow(/Verifikasi identitas/);
    await expect(resetOwnerPin(db, { tenantId: c.tenantId, pin: "1111", confirmedIdentity: true })).rejects.toThrow(/terlalu mudah/);
    const r = await resetOwnerPin(db, { tenantId: c.tenantId, pin: "8642", confirmedIdentity: true });
    expect(r).toMatchObject({ ownerId: c.ownerId, pin: "8642" });
    expect((await app.request("/recovery", { headers: { Authorization: `Bearer ${dev.token}`, [AUTH]: before.body.token! } })).status).toBe(401); // token lama dicabut
    expect((await pinLogin(app, dev.token, c.ownerId, "2468")).status).toBe(401);
    expect((await pinLogin(app, dev.token, c.ownerId, "8642")).status).toBe(200);
    expect(await tq(c.tenantId, "SELECT 1 FROM owner_recovery_codes")).toHaveLength(0);
    const aud = await tq<{ action: string; actor_name: string }>(c.tenantId, "SELECT action, actor_name FROM audit_log WHERE action = 'owner_pin_reset_provider'");
    expect(aud).toEqual([{ action: "owner_pin_reset_provider", actor_name: "Penyedia" }]);
    const all = JSON.stringify(await tq(c.tenantId, "SELECT * FROM audit_log"));
    expect(all).not.toContain("8642");
    expect(all).not.toContain(c.recoveryCode.replace(/-/g, ""));
  });

  it("pemilik tidak ditemukan atau ambigu", async () => {
    const c = await createCustomer(db, { name: "Dua Pemilik", ownerName: "A", ownerPin: "2468" });
    const { createUser } = await import("./provisioning");
    const outlet = (await db.query<{ id: string }>("SELECT id FROM outlets WHERE tenant_id = $1", [c.tenantId])).rows[0]!.id;
    await createUser(db, { tenantId: c.tenantId, name: "B", role: "owner", pin: "8642", outletIds: [outlet] });
    await expect(resetOwnerPin(db, { tenantId: c.tenantId, confirmedIdentity: true })).rejects.toThrow(/lebih dari satu pemilik/);
    await expect(resetOwnerPin(db, { tenantId: "00000000-0000-4000-8000-000000000000", confirmedIdentity: true })).rejects.toThrow(/tidak ditemukan/);
  });
});

describe("perintah CLI", () => {
  it("tenant:create mencetak rahasia sekali dan tautan; tenant:list; reset tanpa flag ditolak; flag tanpa nilai", async () => {
    const out = await runCommand(db, "tenant:create", ["--name", "Kedai CLI", "--owner-name", "Ani", "--owner-pin", "2468"], "https://laci.example");
    expect(out).toMatch(/PIN awal pemilik : 2468/);
    expect(out).toMatch(/Kode pemulihan {3}: [A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/);
    expect(out).toMatch(/https:\/\/laci\.example\/aktivasi\?t=\S{20,}/);
    const tenantId = /Pelanggan dibuat: (\S+)/.exec(out)![1]!;
    expect(await runCommand(db, "tenant:list", [], "x")).toContain("Kedai CLI");
    await expect(runCommand(db, "owner:reset-pin", ["--tenant", tenantId, "--pin", "8642"], "x")).rejects.toThrow(/Verifikasi identitas/);
    expect(await runCommand(db, "owner:reset-pin", ["--tenant", tenantId, "--pin", "8642", "--konfirmasi-verifikasi"], "x")).toContain("8642");
    expect(await runCommand(db, "tenant:suspend", ["--tenant", tenantId], "x")).toContain("dinonaktifkan");
    expect(await runCommand(db, "tenant:activate", ["--tenant", tenantId], "x")).toContain("diaktifkan");
    await expect(runCommand(db, "tenant:create", ["--name", "Tanpa Pemilik"], "x")).rejects.toThrow(/--owner-name wajib/);
    await expect(runCommand(db, "tidak-ada", [], "x")).rejects.toThrow(/tidak dikenal/);
  });
});
