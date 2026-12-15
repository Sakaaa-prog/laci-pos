import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

/** Penjualan tidak pernah hilang atau ditolak (hardening B): urutan terbalik, kasir tak dikenal, kas untuk shift hilang, perangkat dicabut di tengah jalan. */
let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let token: string;
let seq = 0;
const uid = () => crypto.randomUUID();
const activate = async (t: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: t }) })).json()) as { deviceToken: string }).deviceToken;
const mut = (type: string, payload: unknown, clientTs = Date.now()): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs, schemaVersion: MUTATION_SCHEMA_VERSION, payload });
type Result = { id: string; status: string; reason?: string };
const pushRaw = (t: string, mutations: MutationEnvelope[]) => app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
const push = async (t: string, mutations: MutationEnvelope[]) => {
  const r = await pushRaw(t, mutations);
  expect(r.status).toBe(200);
  return ((await r.json()) as { results: Result[] }).results;
};
const open = (shiftId: string, cashierId = seed.users.dimas, openedAt = Date.now()) => mut("shift.open", { shiftId, registerId: seed.registerId, cashierId, cashierName: "Dimas Pratama", label: "Pagi", openedAt, openingCash: 50_000 });
const sale = (shiftId: string, receiptNo: number, createdAt = Date.now(), total = 10_000) => ({
  id: uid(), shiftId, registerId: seed.registerId, receiptNo, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt, discountPercent: 0, subtotal: total, discount: 0, total,
  items: [{ id: uid(), productId: null, name: "Kopi", detail: "", unitPrice: total, qty: 1, lineTotal: total, modifiers: [] }],
  payment: { method: "tunai", amount: total, tendered: total, reference: null },
});
const q = <T,>(sql: string, p: unknown[] = []) => withTenant(db, seed.tenantId, async (tx) => (await tx.query<T & Record<string, unknown>>(sql, p)).rows);

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db, limits: { devicePerMin: 1_000_000 } });
  seed = await seedKedaiPelita(db);
  token = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet A" })).token);
}, 60_000);
afterAll(() => db.close());

describe("hardening penjualan", () => {
  it("urutan terbalik: penjualan datang sebelum buka shift, lalu buka shift dengan id yang sama; keduanya diterima, shift memakai data asli", async () => {
    const shiftId = uid();
    const s = sale(shiftId, 1);
    expect((await push(token, [mut("sale.create", s)])).map((r) => r.status)).toEqual(["applied"]);
    expect((await push(token, [open(shiftId)])).map((r) => r.status)).toEqual(["applied"]);
    const sh = (await q<{ opening_cash: string; label: string | null; conflict: boolean }>("SELECT opening_cash, label, conflict FROM shifts WHERE id = $1", [shiftId]))[0]!;
    expect(Number(sh.opening_cash)).toBe(50_000);
    expect(sh.label).toBe("Pagi");
    // tutup shift setelahnya: ringkasan memakai modal asli dan penjualan yang sudah masuk
    const close = await push(token, [mut("shift.close", { shiftId, registerId: seed.registerId, closedAt: Date.now() + 1000, countedCash: 60_000, expectedCash: 60_000 })]);
    expect(close[0]!.status).toBe("applied");
    expect(Number((await q<{ expected_cash: string }>("SELECT expected_cash FROM shifts WHERE id = $1", [shiftId]))[0]!.expected_cash)).toBe(60_000);
  });

  it("buka shift dengan kasir yang tidak dikenal tidak membuat server galat dan tidak menahan antrean", async () => {
    const shiftId = uid();
    const r = await pushRaw(token, [open(shiftId, uid()), mut("sale.create", sale(shiftId, 2))]);
    expect(r.status).toBe(200);
    const res = ((await r.json()) as { results: Result[] }).results;
    expect(res.map((x) => x.status)).toEqual(["applied", "applied"]);
    expect(await q("SELECT 1 FROM transactions WHERE shift_id = $1", [shiftId])).toHaveLength(1);
  });

  it("kas masuk/keluar untuk shift yang hilang tetap diterima (shift pengganti)", async () => {
    const shiftId = uid();
    const res = await push(token, [mut("cash.movement", { id: uid(), shiftId, registerId: seed.registerId, direction: "out", amount: 5000, note: "Beli es", at: Date.now() })]);
    expect(res[0]!.status).toBe("applied");
    expect(await q("SELECT 1 FROM cash_movements WHERE shift_id = $1", [shiftId])).toHaveLength(1);
  });

  it("perangkat dicabut di tengah jalan: kiriman ditolak 401, lalu perangkat pengganti untuk laci yang sama mengirim ulang tanpa ganda dan tanpa kehilangan", async () => {
    const shiftId = uid();
    const batch1 = [open(shiftId), mut("sale.create", sale(shiftId, 10))];
    expect((await push(token, batch1)).map((r) => r.status)).toEqual(["applied", "applied"]);
    await db.query("UPDATE devices SET revoked_at = now() WHERE token_hash = $1", [(await import("./provisioning")).sha256(token)]);
    const batch2 = [mut("sale.create", sale(shiftId, 11)), mut("sale.create", sale(shiftId, 12))];
    expect((await pushRaw(token, [...batch1, ...batch2])).status).toBe(401);
    expect(await q("SELECT 1 FROM transactions WHERE shift_id = $1", [shiftId])).toHaveLength(1); // yang belum terkirim tetap ada di perangkat
    token = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet A (baru)" })).token);
    const res = await push(token, [...batch1, ...batch2]);
    expect(res.map((r) => r.status)).toEqual(["duplicate", "duplicate", "applied", "applied"]);
    expect(await q("SELECT 1 FROM transactions WHERE shift_id = $1", [shiftId])).toHaveLength(3);
  });
});
