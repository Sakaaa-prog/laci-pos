import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, ownerReportSchema, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, userToken } from "./test-auth";

/**
 * Uji beban kesiapan pilot: 5.000 transaksi dalam satu hari untuk satu outlet, dikirim dalam kumpulan 50 seperti klien.
 * Berat, jadi hanya jalan dengan `pnpm --filter @laci/api load` (LOAD=1). Memakai PGlite, jadi angkanya batas atas yang
 * pesimistis dibanding PostgreSQL sungguhan; ulangi di staging sebelum pilot.
 */
const N = Number(process.env.LOAD_N ?? 5000);
const BATCH = 50;

describe.skipIf(!process.env.LOAD)("uji beban", () => {
  let db: Awaited<ReturnType<typeof createTestDb>>;
  let app: ReturnType<typeof createApp>;
  let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
  let token: string;
  let owner: string;

  beforeAll(async () => {
    db = await createTestDb();
    await migrate(db);
    app = createApp({ db, limits: { devicePerMin: 1_000_000 } });
    seed = await seedKedaiPelita(db);
    const act = async (t: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: t }) })).json()) as { deviceToken: string }).deviceToken;
    token = await act((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" })).token);
    owner = await act((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "HP" })).token);
  }, 60_000);
  afterAll(() => db.close());

  it(`${N} transaksi: semua masuk tepat sekali, laju dan laporan pemilik terukur`, async () => {
    const shiftId = crypto.randomUUID();
    let seq = 0;
    const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: crypto.randomUUID(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
    const all: MutationEnvelope[] = [mut("shift.open", { shiftId, registerId: seed.registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 0 })];
    for (let i = 0; i < N; i++) {
      const items = [1, 2].map((k) => ({ id: crypto.randomUUID(), productId: null, name: `Produk ${k}`, detail: "", unitPrice: 10000, qty: 1, lineTotal: 10000, modifiers: k === 1 ? [{ groupName: "Ukuran", optionName: "Reguler", priceDelta: 0 }] : [] }));
      all.push(mut("sale.create", { id: crypto.randomUUID(), shiftId, registerId: seed.registerId, receiptNo: i + 1, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now(), discountPercent: 0, subtotal: 20000, discount: 0, total: 20000, items, payment: { method: i % 3 ? "tunai" : "qris", amount: 20000, tendered: i % 3 ? 20000 : null, reference: null } }));
    }

    const lat: number[] = [];
    const t0 = performance.now();
    for (let i = 0; i < all.length; i += BATCH) {
      const t = performance.now();
      const res = await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations: all.slice(i, i + BATCH) }) });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { results: { status: string }[] };
      expect(body.results.every((r) => r.status === "applied")).toBe(true);
      lat.push(performance.now() - t);
    }
    const total = performance.now() - t0;
    lat.sort((a, b) => a - b);
    const p95 = lat[Math.floor(lat.length * 0.95)]!;

    const n = await withTenant(db, seed.tenantId, async (tx) => (await tx.query<{ n: number; s: string }>("SELECT count(*)::int AS n, sum(total) AS s FROM transactions WHERE shift_id = $1", [shiftId])).rows[0]!);
    expect(n.n).toBe(N);
    expect(Number(n.s)).toBe(N * 20000);

    const r0 = performance.now();
    const rep = ownerReportSchema.parse(await (await app.request("/reports/owner", { headers: { Authorization: `Bearer ${owner}`, [AUTH]: await userToken(app, owner, seed.users.hendra, "9999") } })).json());
    const reportMs = performance.now() - r0;
    expect(rep.outlets[0]!.today.trx).toBe(N);

    console.log(`BEBAN n=${N} total=${(total / 1000).toFixed(1)}s laju=${(N / (total / 1000)).toFixed(0)} trx/dtk p95-kumpulan(${BATCH})=${p95.toFixed(0)}ms laporan-pemilik=${reportMs.toFixed(0)}ms`);
    // 5.000 transaksi per hari = rata-rata 0,06 trx/dtk; syaratnya jauh di bawah kapasitas terukur.
    expect(N / (total / 1000)).toBeGreaterThan(5);
    expect(reportMs).toBeLessThan(2000);
  }, 600_000);
});
