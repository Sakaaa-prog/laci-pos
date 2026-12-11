import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, MIGRATIONS_DIR } from "./db/migrate";
import { withTenant } from "./db/sql";
import { createTestDb } from "./test-db";

/**
 * Uji migrasi (tugas 3): dari nol sampai terbaru, dan dari tiap versi sebelumnya dengan data contoh terisi.
 * Data contoh ditanam pada versi k (bila skemanya sudah ada), lalu sisa migrasi dijalankan.
 */
const FILES = readdirSync(MIGRATIONS_DIR).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
let work: string;
const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const ids = { o1: "a0000000-0000-4000-8000-000000000001", o2: "a0000000-0000-4000-8000-000000000002", r1: "b0000000-0000-4000-8000-000000000001", r2: "b0000000-0000-4000-8000-000000000002", u1: "c0000000-0000-4000-8000-000000000001", u2: "c0000000-0000-4000-8000-000000000002", s1: "d0000000-0000-4000-8000-000000000001", s2: "d0000000-0000-4000-8000-000000000002", x1: "e0000000-0000-4000-8000-000000000001", x2: "e0000000-0000-4000-8000-000000000002", dev: "f0000000-0000-4000-8000-000000000001" };

/** Salin berkas migrasi pertama `n` ke folder sementara. */
function dirWith(n: number): string {
  const d = join(work, `v${n}`);
  mkdirSync(d, { recursive: true });
  for (const f of FILES.slice(0, n)) copyFileSync(join(MIGRATIONS_DIR, f), join(d, f));
  return d;
}

/** Data contoh dua tenant; hanya memakai kolom yang ada sejak 0003 dan tidak berubah sesudahnya. */
async function seedData(db: Awaited<ReturnType<typeof createTestDb>>, n: number) {
  await db.exec(`
    INSERT INTO tenants (id, name, plan) VALUES ('${T1}', 'Tenant Satu', 'usaha'), ('${T2}', 'Tenant Dua', 'free');
    INSERT INTO outlets (id, tenant_id, name, code, timezone) VALUES ('${ids.o1}', '${T1}', 'Gerai 1', 'G1', 'Asia/Makassar'), ('${ids.o2}', '${T2}', 'Gerai 2', 'G2', 'Asia/Makassar');
    INSERT INTO registers (id, tenant_id, outlet_id, name, code) VALUES ('${ids.r1}', '${T1}', '${ids.o1}', 'Laci 1', 'L1'), ('${ids.r2}', '${T2}', '${ids.o2}', 'Laci 1', 'L1');
    INSERT INTO devices (id, tenant_id, outlet_id, kind, register_id, name) VALUES ('${ids.dev}', '${T1}', '${ids.o1}', 'register', '${ids.r1}', 'Tablet');
    INSERT INTO users (id, tenant_id, name, role, pin_salt, pin_hash) VALUES ('${ids.u1}', '${T1}', 'Kasir Satu', 'cashier', 'garam1', 'hash1'), ('${ids.u2}', '${T2}', 'Kasir Dua', 'cashier', 'garam2', 'hash2');
  `);
  if (n < 4) return;
  await db.exec(`
    INSERT INTO shifts (id, tenant_id, outlet_id, register_id, cashier_id, cashier_name, opened_at, opening_cash) VALUES
      ('${ids.s1}', '${T1}', '${ids.o1}', '${ids.r1}', '${ids.u1}', 'Kasir Satu', '2026-03-31 15:00+00', 100000),
      ('${ids.s2}', '${T2}', '${ids.o2}', '${ids.r2}', '${ids.u2}', 'Kasir Dua', '2026-03-31 15:00+00', 50000);
    INSERT INTO transactions (id, tenant_id, outlet_id, register_id, shift_id, cashier_id, cashier_name, device_id, receipt_no, subtotal, discount, total, business_date, client_created_at)
      VALUES ('${ids.x1}', '${T1}', '${ids.o1}', '${ids.r1}', '${ids.s1}', '${ids.u1}', 'Kasir Satu', '${ids.dev}', 1, 25000, 0, 25000, '2026-03-31', '2026-03-31 15:30+00'),
             ('${ids.x2}', '${T2}', '${ids.o2}', '${ids.r2}', '${ids.s2}', '${ids.u2}', 'Kasir Dua', '${ids.dev}', 1, 9000, 0, 9000, '2026-03-31', '2026-03-31 15:30+00');
    INSERT INTO transaction_items (id, tenant_id, transaction_id, name, unit_price, qty, line_total) VALUES
      ('00000000-0000-4000-8000-0000000000a1', '${T1}', '${ids.x1}', 'Kopi', 12500, 2, 25000), ('00000000-0000-4000-8000-0000000000a2', '${T2}', '${ids.x2}', 'Teh', 9000, 1, 9000);
    INSERT INTO payments (tenant_id, transaction_id, method, amount, tendered) VALUES ('${T1}', '${ids.x1}', 'tunai', 25000, 30000), ('${T2}', '${ids.x2}', 'qris', 9000, NULL);
    INSERT INTO audit_log (id, tenant_id, actor_name, action, at) VALUES ('00000000-0000-4000-8000-0000000000b1', '${T1}', 'Kasir Satu', 'login', now()), ('00000000-0000-4000-8000-0000000000b2', '${T2}', 'Kasir Dua', 'login', now());
  `);
  if (n < 5) return;
  await db.exec(`INSERT INTO void_requests (id, tenant_id, transaction_id, reason, requested_by, requested_by_name, requested_at) VALUES ('00000000-0000-4000-8000-0000000000c1', '${T1}', '${ids.x1}', 'Salah input', '${ids.u1}', 'Kasir Satu', now());`);
}

const num = async (db: Awaited<ReturnType<typeof createTestDb>>, sql: string) => Number((await db.query<{ n: string }>(sql)).rows[0]!.n);

beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), "laci-migrasi-"));
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

describe("migrasi dari nol", () => {
  it("menerapkan semua berkas berurutan, tercatat, dan diulang aman (tidak melakukan apa pun)", async () => {
    const db = await createTestDb();
    const first = await migrate(db);
    expect(first).toEqual(FILES);
    expect(await migrate(db)).toEqual([]);
    expect(await num(db, "SELECT count(*) AS n FROM schema_migrations")).toBe(FILES.length);
    await db.close();
  }, 60_000);

  it("dua instance bersamaan: tiap berkas diterapkan tepat sekali", async () => {
    const db = await createTestDb();
    const [a, b] = await Promise.all([migrate(db), migrate(db)]);
    expect([...a, ...b].sort()).toEqual(FILES);
    expect(await num(db, "SELECT count(*) AS n FROM schema_migrations")).toBe(FILES.length);
    await db.close();
  }, 60_000);

  it("migrasi yang gagal dibatalkan seluruhnya dan tidak dicatat; sisanya tidak dijalankan", async () => {
    const db = await createTestDb();
    const d = join(work, "rusak");
    mkdirSync(d);
    for (const f of FILES.slice(0, 2)) copyFileSync(join(MIGRATIONS_DIR, f), join(d, f));
    writeFileSync(join(d, "0002_rusak.sql"), "CREATE TABLE tabel_setengah (id int); SELECT * FROM tabel_tidak_ada;");
    await expect(migrate(db, d)).rejects.toThrow(/0002_rusak\.sql gagal/);
    expect(await num(db, "SELECT count(*) AS n FROM schema_migrations")).toBe(2);
    expect(await num(db, "SELECT count(*) AS n FROM information_schema.tables WHERE table_name = 'tabel_setengah'")).toBe(0);
    await db.close();
  }, 60_000);
});

describe("migrasi dari tiap versi dengan data contoh", () => {
  for (let n = 0; n < FILES.length; n++) {
    it(`dari versi ${n} (${n === 0 ? "kosong" : FILES[n - 1]}) ke terbaru: data utuh, RLS dan audit hanya-tambah berlaku`, async () => {
      const db = await createTestDb();
      if (n > 0) expect((await migrate(db, dirWith(n))).length).toBe(n);
      if (n >= 2) await seedData(db, n);
      const applied = await migrate(db);
      expect(applied).toEqual(FILES.slice(n));
      expect(await migrate(db)).toEqual([]);

      if (n >= 4) {
        // tidak ada kehilangan data
        expect(await num(db, "SELECT count(*) AS n FROM transactions")).toBe(2);
        expect(await num(db, "SELECT sum(total) AS n FROM transactions")).toBe(34_000);
        expect(await num(db, "SELECT count(*) AS n FROM transaction_items")).toBe(2);
        expect(await num(db, "SELECT count(*) AS n FROM payments")).toBe(2);
        expect(await num(db, "SELECT count(*) AS n FROM audit_log")).toBe(2);
        expect(await num(db, "SELECT count(*) AS n FROM shifts")).toBe(2);
        if (n >= 5) expect(await num(db, "SELECT count(*) AS n FROM void_requests")).toBe(1);
        expect(await num(db, "SELECT count(*) AS n FROM transactions WHERE updated_at IS NOT NULL")).toBe(2);
        const u = (await db.query<{ pin_salt: string; pin_hash: string; pin_secret: string | null }>("SELECT pin_salt, pin_hash, pin_secret FROM users WHERE id = $1", [ids.u1])).rows[0]!;
        expect(u).toEqual({ pin_salt: "garam1", pin_hash: "hash1", pin_secret: null });

        // RLS: tiap tenant hanya melihat datanya sendiri; tanpa tenant tidak melihat apa pun
        for (const [t, expected] of [[T1, 25_000], [T2, 9_000]] as const) {
          const seen = await withTenant(db, t, async (tx) => (await tx.query<{ total: string }>("SELECT total FROM transactions")).rows.map((r) => Number(r.total)));
          expect(seen).toEqual([expected]);
          expect(await withTenant(db, t, async (tx) => (await tx.query("SELECT 1 FROM audit_log")).rows.length)).toBe(1);
        }
        const none = await db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE laci_app");
          return (await tx.query("SELECT 1 FROM transactions")).rows.length;
        });
        expect(none).toBe(0);

        // audit_log hanya-tambah, lewat peran aplikasi dan lewat pemilik skema
        const denied = async (sql: string, asApp: boolean) => {
          await expect(db.transaction(async (tx) => {
            if (asApp) await withTenantIn(tx, T1);
            await tx.exec(sql);
          })).rejects.toThrow();
        };
        await denied("UPDATE audit_log SET action = 'x'", false);
        await denied("DELETE FROM audit_log", false);
        await denied("UPDATE audit_log SET action = 'x'", true);
        await denied("DELETE FROM audit_log", true);
        await denied("TRUNCATE audit_log", true);
        await denied("TRUNCATE audit_log", false);
        // transaksi tidak pernah dihapus atau diubah (kecuali status)
        await denied("DELETE FROM transactions", false);
        await denied("UPDATE transactions SET total = 1", false);
        expect(await num(db, "SELECT count(*) AS n FROM audit_log")).toBe(2);
      }

      // kolom yang dihapus/ditambah migrasi lanjutan
      const cols = async (t: string) => (await db.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_name = $1", [t])).rows.map((r) => r.column_name);
      expect(await cols("products")).not.toContain("cost");
      expect(await cols("products")).toContain("photo_key");
      expect(await cols("users")).toEqual(expect.arrayContaining(["pin_unlocked_at", "pin_secret"]));
      await db.close();
    }, 120_000);
  }
});

async function withTenantIn(tx: { exec(s: string): Promise<void>; query(t: string, p?: unknown[]): Promise<unknown> }, tenantId: string) {
  await tx.exec("SET LOCAL ROLE laci_app");
  await tx.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
}
