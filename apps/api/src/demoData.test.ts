import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { seedDemoHistory } from "./demoData";
import { seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
});
afterAll(() => db.close());

describe("riwayat demo", () => {
  it("mengisi penjualan 7 hari dengan semua metode bayar, shift tertutup, dan void bercampur status", async () => {
    const seed = await seedKedaiPelita(db);
    const app = createApp({ db, limits: { pinPerMin: 100000, activatePerMin: 100000 } });
    const r = await seedDemoHistory(db, app, seed, { now: Date.UTC(2026, 11, 14, 5, 0) }); // 13:00 WITA
    expect(r.sales).toBeGreaterThan(60);
    const methods = (await db.query<{ method: string }>("SELECT DISTINCT method FROM payments")).rows.map((x) => x.method).sort();
    expect(methods).toEqual(["debit", "qris", "transfer", "tunai"]);
    expect(Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM shifts WHERE closed_at IS NULL")).rows[0]!.n)).toBe(0); // tidak ada shift menggantung: demo mulai dengan buka shift
    expect(Number((await db.query<{ n: number }>("SELECT count(DISTINCT business_date)::int AS n FROM transactions")).rows[0]!.n)).toBe(7);
    const flags = Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM transactions WHERE cardinality(flags) > 0")).rows[0]!.n);
    expect(flags).toBe(0);
    const st = (await db.query<{ status: string; n: number }>("SELECT status, count(*)::int AS n FROM void_requests GROUP BY status")).rows;
    expect(Object.fromEntries(st.map((x) => [x.status, Number(x.n)]))).toEqual({ approved: 2, rejected: 1, pending: 2 });
  }, 120_000);
});
