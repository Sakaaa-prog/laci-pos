import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, PULL_OVERLAP_MS, pullResponseSchema, type MutationEnvelope, type PullResponse } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { createOutlet, createRegister, linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let tokenA: string;
let tokenB: string;
let tokenOwner: string;
let tokenOther: string;
let reg2: string;
let seq = 0;
const uid = () => crypto.randomUUID();
const activate = async (token: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })).json()) as { deviceToken: string }).deviceToken;
const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
const push = async (token: string, mutations: MutationEnvelope[]) => {
  const r = await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
  return ((await r.json()) as { results: { status: string }[] }).results.map((x) => x.status);
};
const pull = async (token: string, since = 0) => {
  const r = await app.request(`/sync/pull?since=${since}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: r.status, body: r.status === 200 ? pullResponseSchema.parse(await r.json()) : ((await r.json()) as unknown) };
};
const ok = async (token: string, since = 0) => (await pull(token, since)).body as PullResponse;

const shiftId = uid();
const open = (id: string, registerId: string, cashierId: string) => mut("shift.open", { shiftId: id, registerId, cashierId, cashierName: "Kasir", label: "Pagi", openedAt: Date.now(), openingCash: 200000 });
const sale = (sid: string, registerId: string, receiptNo: number, total: number, items?: unknown[]) => ({
  id: uid(), shiftId: sid, registerId, receiptNo, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now() - 1000, discountPercent: 10, subtotal: total, discount: 0, total,
  items: items ?? [{ id: uid(), productId: null, name: "Kopi Susu", detail: "Besar", unitPrice: total, qty: 1, lineTotal: total, modifiers: [{ groupName: "Ukuran", optionName: "Besar", priceDelta: 4000 }] }],
  payment: { method: "debit", amount: total, tendered: null, reference: "4821" },
});

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db });
  seed = await seedKedaiPelita(db);
  await db.query("UPDATE tenants SET plan = 'usaha'"); // beberapa perangkat laci per gerai
  reg2 = (await createRegister(db, { tenantId: seed.tenantId, outletId: seed.outletId, name: "Laci 2", code: "L2" })) as string;
  const other = await createOutlet(db, { tenantId: seed.tenantId, name: "Antang", code: "ANT", timezone: "Asia/Makassar" });
  const regOther = (await createRegister(db, { tenantId: seed.tenantId, outletId: other, name: "Laci Antang", code: "A1" })) as string;
  tokenA = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet A" })).token);
  tokenB = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: reg2, name: "Tablet B" })).token);
  tokenOwner = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "HP" })).token);
  tokenOther = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: other, kind: "register", registerId: regOther, name: "Tablet Antang" })).token);
  await push(tokenOther, [open(uid(), regOther, seed.users.dimas)]);
});
afterAll(() => db.close());

describe("GET /sync/pull", () => {
  const a = { sale1: null as ReturnType<typeof sale> | null, sale2: null as ReturnType<typeof sale> | null };
  const voidReq = { id: uid(), transactionId: "", reason: "Salah input", requestedBy: "", requestedByName: "Dimas Pratama", at: Date.now() };
  let cursor = 0;

  it("tablet B menarik shift, penjualan lengkap, kas, permintaan void, dan audit dari tablet A", async () => {
    a.sale1 = sale(shiftId, seed.registerId, 1, 30000);
    a.sale2 = sale(shiftId, seed.registerId, 2, 12000);
    voidReq.transactionId = a.sale2.id;
    voidReq.requestedBy = seed.users.dimas;
    const cash = { id: uid(), shiftId, registerId: seed.registerId, direction: "out", amount: 15000, note: "Es batu", at: Date.now() };
    const auditId = uid();
    expect(await push(tokenA, [open(shiftId, seed.registerId, seed.users.dimas), mut("sale.create", a.sale1), mut("sale.create", a.sale2), mut("cash.movement", cash), mut("void.request", voidReq),
      mut("audit.log", { id: auditId, actorId: seed.users.dimas, actorName: "Dimas Pratama", action: "login", meta: {}, at: Date.now() }),
      mut("audit.log", { id: uid(), actorId: seed.users.dimas, actorName: "Dimas Pratama", action: "aksi_masa_depan", meta: {}, at: Date.now() })])).toEqual(Array(7).fill("applied"));

    const r = await ok(tokenB);
    expect(r.more).toBe(false);
    cursor = r.cursor;
    expect(r.shifts).toEqual([expect.objectContaining({ id: shiftId, userName: "Kasir", label: "Pagi", registerId: seed.registerId, openingCash: 200000, closedAt: null, countedCash: null })]);
    expect(r.transactions.map((t) => t.receiptNo).sort()).toEqual([1, 2]);
    const t1 = r.transactions.find((t) => t.id === a.sale1!.id)!;
    expect(t1).toMatchObject({ total: 30000, method: "debit", reference: "4821", tendered: null, status: "completed", discountPercent: 10, cashierName: "Dimas Pratama" });
    expect(t1.items).toEqual([expect.objectContaining({ name: "Kopi Susu", detail: "Besar", unitPrice: 30000, qty: 1, lineTotal: 30000, modifiers: [{ groupName: "Ukuran", optionName: "Besar", priceDelta: 4000 }] })]);
    expect(r.cashMovements).toEqual([expect.objectContaining({ id: cash.id, direction: "out", amount: 15000, note: "Es batu" })]);
    expect(r.voidRequests).toEqual([expect.objectContaining({ id: voidReq.id, status: "pending", reason: "Salah input", decidedBy: null })]);
    expect(r.audit.map((x) => x.action)).toEqual(["login"]); // aksi tak dikenal tidak ikut
  });

  it("tarikan ulang dari kursor (dengan tumpang tindih) idempoten dan tanpa perubahan baru tidak membawa baris di luar jendela", async () => {
    const again = await ok(tokenB, cursor - PULL_OVERLAP_MS);
    expect(again.transactions).toHaveLength(2);
    const quiet = await ok(tokenB, cursor + 1);
    expect(quiet).toMatchObject({ transactions: [], voidRequests: [], shifts: [], cashMovements: [], audit: [], more: false });
    expect(quiet.cursor).toBeGreaterThanOrEqual(cursor);
  });

  it("keputusan void dari tablet B (pemilik) sampai ke tablet A: status transaksi menjadi void dan permintaan disetujui", async () => {
    await new Promise((r) => setTimeout(r, 15));
    const ownerAuth = await userToken(app, tokenB, seed.users.hendra, "9999");
    const d = await app.request("/void/decide", { method: "POST", headers: { Authorization: `Bearer ${tokenB}`, "Content-Type": "application/json", [AUTH]: ownerAuth }, body: JSON.stringify({ requestId: voidReq.id, decision: "approve", auditId: uid(), receipt: "#2" }) });
    expect(d.status).toBe(200);
    const r = await ok(tokenA, cursor - PULL_OVERLAP_MS);
    expect(r.transactions.find((t) => t.id === a.sale2!.id)).toMatchObject({ status: "void" });
    expect(r.voidRequests.find((v) => v.id === voidReq.id)).toMatchObject({ status: "approved", decidedByName: "Hendra Wijaya" });
    // dari kursor persis: hanya yang berubah
    const only = await ok(tokenA, cursor + 1);
    expect(only.transactions.map((t) => t.id)).toEqual([a.sale2!.id]);
    expect(only.voidRequests.map((v) => v.id)).toEqual([voidReq.id]);
    expect(only.shifts).toEqual([]);
  });

  it("tutup shift muncul sebagai perubahan shift dengan saldo seharusnya hitungan server", async () => {
    const before = (await ok(tokenB)).cursor;
    await new Promise((r) => setTimeout(r, 15));
    await push(tokenA, [mut("shift.close", { shiftId, registerId: seed.registerId, closedAt: Date.now(), countedCash: 190000, expectedCash: 0 })]);
    const r = await ok(tokenB, before);
    expect(r.shifts).toHaveLength(1);
    expect(r.shifts[0]).toMatchObject({ id: shiftId, countedCash: 190000 });
    expect(r.shifts[0]!.closedAt).not.toBeNull();
    expect(r.shifts[0]!.expectedCash).not.toBeNull();
  });

  it("gerai lain tidak terbaca, dan perangkat pemilik (HP) tidak boleh menarik", async () => {
    const other = await ok(tokenOther);
    expect(other.transactions).toEqual([]);
    expect(other.shifts).toHaveLength(1);
    expect(other.shifts[0]!.id).not.toBe(shiftId);
    expect((await pull(tokenOwner)).status).toBe(403);
    expect((await app.request("/sync/pull?since=0")).status).toBe(401);
    expect((await pull(tokenB, -5)).status).toBe(400);
  });

  it("tarikan pertama hanya 30 hari terakhir", async () => {
    const old = sale(shiftId, seed.registerId, 99, 5000);
    await push(tokenA, [mut("sale.create", old)]);
    await db.query("ALTER TABLE transactions DISABLE TRIGGER transactions_touch");
    await db.query("UPDATE transactions SET updated_at = now() - interval '31 days' WHERE id = $1", [old.id]);
    await db.query("ALTER TABLE transactions ENABLE TRIGGER transactions_touch");
    expect((await ok(tokenB)).transactions.some((t) => t.id === old.id)).toBe(false);
  });
});
