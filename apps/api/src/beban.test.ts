import { mkdirSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, ownerReportSchema, pullResponseSchema, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { createRegister, linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, userToken } from "./test-auth";

/**
 * Uji beban dan korupsi ringan (tugas C): 5.000 transaksi dari 3 perangkat simulasi (3 laci) lewat /sync/push dengan PGlite,
 * penarikan data dari satu perangkat, kirim ulang seluruhnya (tanpa duplikat), total kas dan laporan harian dicocokkan dengan hitungan lokal.
 * Berat, jadi hanya jalan dengan `pnpm test:beban` (BEBAN=1); tidak ikut `pnpm check`. Hasil dicatat di docs/PERFORMA.md.
 */
const N = Number(process.env.BEBAN_N ?? 5000);
const DEVICES = 3;
const BATCH = 50;
const OPENING = 100_000;

type Dev = { token: string; registerId: string; shiftId: string; muts: MutationEnvelope[]; cash: number; omzet: number; count: number };

describe.skipIf(!process.env.BEBAN)("uji beban 3 perangkat", () => {
  let db: Awaited<ReturnType<typeof createTestDb>>;
  let app: ReturnType<typeof createApp>;
  let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
  let owner: string;
  const devs: Dev[] = [];
  const act = async (t: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: t }) })).json()) as { deviceToken: string }).deviceToken;
  const pushBatch = async (token: string, mutations: MutationEnvelope[]) => {
    const res = await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
    expect(res.status).toBe(200);
    return ((await res.json()) as { results: { status: string }[] }).results;
  };

  beforeAll(async () => {
    db = await createTestDb();
    await migrate(db);
    app = createApp({ db, limits: { devicePerMin: 10_000_000 } });
    seed = await seedKedaiPelita(db);
    owner = await act((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "HP" })).token);
    for (let d = 0; d < DEVICES; d++) {
      const registerId = d === 0 ? seed.registerId : ((await createRegister(db, { tenantId: seed.tenantId, outletId: seed.outletId, name: `Laci ${d + 1}`, code: `L${d + 1}` })) as string);
      const token = await act((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId, name: `Tablet ${d + 1}` })).token);
      devs.push({ token, registerId, shiftId: crypto.randomUUID(), muts: [], cash: 0, omzet: 0, count: 0 });
    }
  }, 120_000);
  afterAll(() => db.close());

  it(`${N} transaksi dari ${DEVICES} perangkat: tepat sekali, kas dan laporan harian cocok, kirim ulang tanpa duplikat`, async () => {
    let seq = 0;
    const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: crypto.randomUUID(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
    for (const d of devs) d.muts.push(mut("shift.open", { shiftId: d.shiftId, registerId: d.registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now() - 3600_000, openingCash: OPENING }));
    for (let i = 0; i < N; i++) {
      const d = devs[i % DEVICES]!;
      const price = 5000 + (i % 17) * 1000;
      const qty = 1 + (i % 3);
      const total = price * qty;
      const method = (["tunai", "qris", "debit", "transfer"] as const)[i % 4]!;
      d.count++;
      d.omzet += total;
      if (method === "tunai") d.cash += total;
      d.muts.push(
        mut("sale.create", {
          id: crypto.randomUUID(), shiftId: d.shiftId, registerId: d.registerId, receiptNo: d.count, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now() - 1000,
          discountPercent: 0, subtotal: total, discount: 0, total,
          items: [{ id: crypto.randomUUID(), productId: null, name: `Produk ${i % 17}`, detail: "", unitPrice: price, qty, lineTotal: total, modifiers: i % 5 === 0 ? [{ groupName: "Ukuran", optionName: "Reguler", priceDelta: 0 }] : [] }],
          payment: { method, amount: total, tendered: method === "tunai" ? total : null, reference: method === "transfer" || method === "debit" ? `REF${i}` : null },
        }),
      );
    }
    for (const d of devs) d.muts.push(mut("shift.close", { shiftId: d.shiftId, registerId: d.registerId, closedAt: Date.now(), countedCash: OPENING + d.cash, expectedCash: OPENING + d.cash }));

    // Ketiga perangkat mengirim bergantian (kumpulan 50), seperti tablet yang kembali online bersamaan.
    const lat: number[] = [];
    const t0 = performance.now();
    const cursors = devs.map(() => 0);
    for (let more = true; more; ) {
      more = false;
      for (const [k, d] of devs.entries()) {
        if (cursors[k]! >= d.muts.length) continue;
        more = true;
        const t = performance.now();
        const res = await pushBatch(d.token, d.muts.slice(cursors[k], cursors[k]! + BATCH));
        lat.push(performance.now() - t);
        expect(res.every((r) => r.status === "applied")).toBe(true);
        cursors[k]! += BATCH;
      }
    }
    const pushMs = performance.now() - t0;
    lat.sort((a, b) => a - b);
    const p95 = lat[Math.floor(lat.length * 0.95)]!;

    // Kirim ulang seluruhnya (jawaban hilang): semua duplicate, tidak ada baris baru.
    const r0 = performance.now();
    for (const d of devs) for (let i = 0; i < d.muts.length; i += BATCH) expect((await pushBatch(d.token, d.muts.slice(i, i + BATCH))).every((r) => r.status === "duplicate")).toBe(true);
    const resendMs = performance.now() - r0;

    // Total, duplikat, dan kas per shift.
    const rows = await withTenant(db, seed.tenantId, async (tx) => ({
      n: (await tx.query<{ n: number; u: number; s: string }>("SELECT count(*)::int AS n, count(DISTINCT id)::int AS u, sum(total) AS s FROM transactions")).rows[0]!,
      items: (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM transaction_items")).rows[0]!.n,
      pay: (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM payments")).rows[0]!.n,
      dupReceipt: (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM (SELECT register_id, receipt_no FROM transactions GROUP BY 1, 2 HAVING count(*) > 1) x")).rows[0]!.n,
      flagged: (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM transactions WHERE cardinality(flags) > 0")).rows[0]!.n,
      shifts: (await tx.query<{ id: string; expected_cash: string; variance: string }>("SELECT id, expected_cash, variance FROM shifts")).rows,
    }));
    expect(rows.n.n).toBe(N);
    expect(rows.n.u).toBe(N);
    expect(Number(rows.n.s)).toBe(devs.reduce((a, d) => a + d.omzet, 0));
    expect(rows.items).toBe(N);
    expect(rows.pay).toBe(N);
    expect(rows.dupReceipt).toBe(0);
    expect(rows.flagged).toBe(0);
    for (const d of devs) {
      const sh = rows.shifts.find((s) => s.id === d.shiftId)!;
      expect(Number(sh.expected_cash)).toBe(OPENING + d.cash);
      expect(Number(sh.variance)).toBe(0);
    }

    // Laporan pemilik (hari ini) harus sama dengan hitungan lokal.
    const q0 = performance.now();
    const rep = ownerReportSchema.parse(await (await app.request("/reports/owner", { headers: { Authorization: `Bearer ${owner}`, [AUTH]: await userToken(app, owner, seed.users.hendra, "9999") } })).json());
    const reportMs = performance.now() - q0;
    expect(rep.outlets[0]!.today.trx).toBe(N);
    expect(rep.outlets[0]!.today.omzet).toBe(devs.reduce((a, d) => a + d.omzet, 0));

    // Tarik data dari satu perangkat sampai habis.
    const p0 = performance.now();
    let since = 0;
    let pulled = 0;
    let pages = 0;
    const seen = new Set<string>();
    for (;;) {
      const res = pullResponseSchema.parse(await (await app.request(`/sync/pull?since=${since}`, { headers: { Authorization: `Bearer ${devs[0]!.token}` } })).json());
      pages++;
      for (const t of res.transactions) seen.add(t.id);
      pulled += res.transactions.length;
      since = res.cursor;
      if (!res.more) break;
    }
    const pullMs = performance.now() - p0;
    expect(seen.size).toBe(N); // seluruh gerai, tanpa lewat
    expect(pulled).toBeGreaterThanOrEqual(N);

    const out = { n: N, perangkat: DEVICES, pushDetik: +(pushMs / 1000).toFixed(1), lajuTrxPerDetik: Math.round(N / (pushMs / 1000)), p95KumpulanMs: Math.round(p95), kirimUlangDetik: +(resendMs / 1000).toFixed(1), laporanPemilikMs: Math.round(reportMs), tarikDetik: +(pullMs / 1000).toFixed(1), tarikHalaman: pages };
    // console.log disembunyikan pelari tes pada keluaran non-TTY; hasil ditulis ke berkas (di .gitignore) dan dicetak ke stderr.
    mkdirSync("../../.data", { recursive: true });
    writeFileSync("../../.data/beban.json", JSON.stringify(out, null, 2));
    process.stderr.write(`BEBAN ${JSON.stringify(out)}\n`);
    expect(reportMs).toBeLessThan(2000);
  }, 1_800_000);
});
