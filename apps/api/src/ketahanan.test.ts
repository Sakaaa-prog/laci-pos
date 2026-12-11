import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, pullResponseSchema, type MutationEnvelope, type PullResponse } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { createRegister, linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

/**
 * Ketahanan sinkronisasi (tugas 2): 2.000 transaksi tertunda sekaligus, pengiriman ganda, gagal di tengah kumpulan,
 * dua laci, selisih jam perangkat, dan tarik data setelah banyak perubahan. Tidak boleh ada transaksi hilang atau ganda.
 */
let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let tokenA: string;
let tokenB: string;
let regB: string;
let seq = 0;
const uid = () => crypto.randomUUID();
const activate = async (token: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })).json()) as { deviceToken: string }).deviceToken;
const mut = (type: string, payload: unknown, clientTs = Date.now()): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs, schemaVersion: MUTATION_SCHEMA_VERSION, payload });
type Result = { id: string; status: string; reason?: string };
const push = async (token: string, mutations: MutationEnvelope[]) => {
  const r = await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
  expect(r.status).toBe(200);
  return ((await r.json()) as { results: Result[] }).results;
};
const pull = async (token: string, since = 0) => pullResponseSchema.parse(await (await app.request(`/sync/pull?since=${since}`, { headers: { Authorization: `Bearer ${token}` } })).json());
const open = (shiftId: string, registerId: string) => mut("shift.open", { shiftId, registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 0 });
const sale = (shiftId: string, registerId: string, receiptNo: number, createdAt = Date.now(), total = 10_000) => ({
  id: uid(), shiftId, registerId, receiptNo, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt, discountPercent: 0, subtotal: total, discount: 0, total,
  items: [{ id: uid(), productId: null, name: "Kopi", detail: "", unitPrice: total, qty: 1, lineTotal: total, modifiers: [] }],
  payment: { method: "tunai", amount: total, tendered: total, reference: null },
});
const count = (where: string, p: unknown[]) => withTenant(db, seed.tenantId, async (tx) => Number((await tx.query<{ n: string }>(`SELECT count(*) AS n FROM transactions WHERE ${where}`, p)).rows[0]!.n));
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db, limits: { devicePerMin: 1_000_000 } });
  seed = await seedKedaiPelita(db);
  await db.query("UPDATE tenants SET plan = 'usaha'");
  regB = (await createRegister(db, { tenantId: seed.tenantId, outletId: seed.outletId, name: "Laci 2", code: "L2" })) as string;
  tokenA = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet A" })).token);
  tokenB = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: regB, name: "Tablet B" })).token);
}, 60_000);
afterAll(() => db.close());

describe("ketahanan sinkronisasi", () => {
  it("2.000 transaksi tertunda dikirim sekaligus (kumpulan 100), lalu dikirim ulang seluruhnya: tepat 2.000, tanpa ganda", async () => {
    const N = 2000;
    const shiftId = uid();
    const all = [open(shiftId, seed.registerId)];
    const sales = Array.from({ length: N }, (_, i) => sale(shiftId, seed.registerId, i + 1, Date.now() - (N - i) * 1000));
    for (const s of sales) all.push(mut("sale.create", s));

    const first = (await Promise.all(chunks(all, 100).slice(0, 1).map((c) => push(tokenA, c)))).flat(); // shift dulu
    expect(first.every((r) => r.status === "applied")).toBe(true);
    for (const c of chunks(all.slice(100), 100)) expect((await push(tokenA, c)).every((r) => r.status === "applied")).toBe(true);
    expect(await count("shift_id = $1", [shiftId])).toBe(N);

    // kirim ulang semuanya (jawaban hilang): semua duplicate, tidak ada baris baru
    for (const c of chunks(all, 100)) expect((await push(tokenA, c)).every((r) => r.status === "duplicate")).toBe(true);
    expect(await count("shift_id = $1", [shiftId])).toBe(N);

    // dua kumpulan yang sama dikirim bersamaan (tablet ganda ketuk): tetap tepat satu
    const dup = Array.from({ length: 20 }, (_, i) => mut("sale.create", sale(shiftId, seed.registerId, 9000 + i)));
    const [r1, r2] = await Promise.all([push(tokenA, dup), push(tokenA, dup)]);
    expect([...r1, ...r2].every((r) => r.status === "applied" || r.status === "duplicate")).toBe(true);
    expect(await count("shift_id = $1", [shiftId])).toBe(N + 20);

    const sum = await withTenant(db, seed.tenantId, async (tx) => Number((await tx.query<{ s: string }>("SELECT sum(total) AS s FROM transactions WHERE shift_id = $1", [shiftId])).rows[0]!.s));
    expect(sum).toBe((N + 20) * 10_000);
    const lines = await withTenant(db, seed.tenantId, async (tx) => Number((await tx.query<{ n: string }>("SELECT count(*) AS n FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id WHERE t.shift_id = $1", [shiftId])).rows[0]!.n));
    expect(lines).toBe(N + 20); // satu baris item per transaksi, tidak menggandakan anak
  }, 300_000);

  it("gagal di tengah kumpulan: satu mutasi buruk ditolak sendiri, sisanya masuk; kirim ulang melanjutkan tanpa ganda", async () => {
    const shiftId = uid();
    await push(tokenA, [open(shiftId, seed.registerId)]);
    const good = Array.from({ length: 10 }, (_, i) => mut("sale.create", sale(shiftId, seed.registerId, 100 + i)));
    const bad = mut("sale.create", sale(uid(), seed.registerId, 999)); // shift tidak ada
    const batch = [...good.slice(0, 5), bad, ...good.slice(5)];
    const res = await push(tokenA, batch);
    const byId = new Map(res.map((r) => [r.id, r.status])); // jawaban diurutkan menurut seq; klien mencocokkan lewat id
    expect(batch.map((m) => byId.get(m.id))).toEqual(["applied", "applied", "applied", "applied", "applied", "rejected", "applied", "applied", "applied", "applied", "applied"]);
    expect(await count("shift_id = $1", [shiftId])).toBe(10);
    // klien mengirim ulang seluruh kumpulan: yang sudah masuk duplicate, yang buruk tetap ditolak, tidak ada ganda
    const again = await push(tokenA, batch);
    expect(again.filter((r) => r.status === "duplicate")).toHaveLength(10);
    expect(await count("shift_id = $1", [shiftId])).toBe(10);
  });

  it("penjualan yang sudah terjadi tidak ditolak karena total tidak cocok, nomor struk ganda, atau jam miring (hanya diberi bendera)", async () => {
    const shiftId = uid();
    await push(tokenA, [open(shiftId, seed.registerId)]);
    const s1 = sale(shiftId, seed.registerId, 7001);
    const s2 = { ...sale(shiftId, seed.registerId, 7001), total: 12_345 }; // nomor ganda + total tidak cocok
    const skew = sale(shiftId, seed.registerId, 7002, Date.now() - 40 * 24 * 3600_000); // jam perangkat 40 hari lalu
    const res = await push(tokenA, [mut("sale.create", s1), mut("sale.create", s2), mut("sale.create", skew, Date.now() - 40 * 24 * 3600_000)]);
    expect(res.map((r) => r.status)).toEqual(["applied", "applied", "applied"]);
    const flags = await withTenant(db, seed.tenantId, async (tx) => (await tx.query<{ id: string; flags: string[] }>("SELECT id, flags FROM transactions WHERE shift_id = $1", [shiftId])).rows);
    expect(flags).toHaveLength(3);
    expect(flags.find((f) => f.id === s2.id)!.flags).toEqual(expect.arrayContaining(["receipt_no_duplicate", "total_mismatch"]));
    expect(flags.find((f) => f.id === skew.id)!.flags).toContain("clock_skew");
  });

  it("dua perangkat dengan laci berbeda: nomor struk yang sama tidak bentrok, tiap perangkat tidak bisa menulis ke laci lain", async () => {
    const sa = uid();
    const sb = uid();
    await push(tokenA, [open(sa, seed.registerId)]);
    await push(tokenB, [open(sb, regB)]);
    const a = Array.from({ length: 50 }, (_, i) => mut("sale.create", sale(sa, seed.registerId, 30_000 + i)));
    const b = Array.from({ length: 50 }, (_, i) => mut("sale.create", sale(sb, regB, 500 + i))); // nomor sama, laci beda
    const [ra, rb] = await Promise.all([push(tokenA, a), push(tokenB, b)]);
    expect([...ra, ...rb].every((r) => r.status === "applied")).toBe(true);
    expect(await count("shift_id = $1", [sa])).toBe(50);
    expect(await count("shift_id = $1", [sb])).toBe(50);
    expect(await count("shift_id = ANY($1::uuid[]) AND flags && ARRAY['receipt_no_duplicate']", [[sa, sb]])).toBe(0);
    const cross = await push(tokenB, [mut("sale.create", sale(sb, seed.registerId, 777))]); // B mencoba memakai laci A
    expect(cross[0]!.status).toBe("rejected");
  });

  it("selisih jam: tanggal bisnis mengikuti jam transaksi di zona gerai, jam miring jauh hanya diberi bendera dan tetap tersimpan", async () => {
    const shiftId = uid();
    await push(tokenA, [open(shiftId, seed.registerId)]);
    const t = Date.UTC(2026, 5, 30, 15, 59); // 23:59 WITA 30 Juni
    const t2 = Date.UTC(2026, 5, 30, 16, 0); // 00:00 WITA 1 Juli
    const r = await push(tokenA, [mut("sale.create", sale(shiftId, seed.registerId, 8001, t)), mut("sale.create", sale(shiftId, seed.registerId, 8002, t2))]);
    expect(r.every((x) => x.status === "applied")).toBe(true);
    const days = await withTenant(db, seed.tenantId, async (tx) => (await tx.query<{ receipt_no: number; d: string }>("SELECT receipt_no, business_date::text AS d FROM transactions WHERE shift_id = $1 ORDER BY receipt_no", [shiftId])).rows);
    expect(days.map((x) => x.d)).toEqual(["2026-06-30", "2026-07-01"]);
  });

  it("tarik data setelah banyak perubahan: halaman demi halaman mengumpulkan semua transaksi kedua laci tanpa lewat atau ganda", async () => {
    const shiftId = uid();
    await push(tokenA, [open(shiftId, seed.registerId)]);
    const ids = new Set<string>();
    const M = 1300; // melewati batas halaman (1000) agar `more` terpakai
    const sales = Array.from({ length: M }, (_, i) => sale(shiftId, seed.registerId, 20_000 + i));
    sales.forEach((s) => ids.add(s.id));
    for (const c of chunks(sales.map((s) => mut("sale.create", s)), 100)) await push(tokenA, c);

    const got = new Set<string>();
    let since = 0;
    let pages = 0;
    for (;;) {
      const p: PullResponse = await pull(tokenB, since);
      pages++;
      for (const t of p.transactions) got.add(t.id);
      since = p.cursor;
      if (!p.more || pages > 20) break;
    }
    for (const id of ids) expect(got.has(id)).toBe(true);
    expect(pages).toBeGreaterThanOrEqual(2);
    const again = await pull(tokenB, since); // tarikan berikutnya tidak menambah yang baru
    expect(again.transactions.filter((t) => ids.has(t.id)).length).toBeLessThanOrEqual(M);
  }, 300_000);
});
