import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, ownerReportSchema, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { createOutlet, createRegister, linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let ownerToken: string;
let regToken: string;
let outlet2: string;
let seq = 0;
let hpAuth = "";
let cashierAuth = "";
let regOwnerAuth = "";
let reg2Token = "";
const uid = () => crypto.randomUUID();

const activate = async (token: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })).json()) as { deviceToken: string }).deviceToken;
const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
const push = (token: string, mutations: MutationEnvelope[]) => app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
const get = (token: string, auth: string | null = hpAuth) => app.request("/reports/owner", { headers: { Authorization: `Bearer ${token}`, ...(auth ? { [AUTH]: auth } : {}) } });
const q = <T>(sql: string, p: unknown[] = []) => withTenant(db, seed.tenantId, async (tx) => (await tx.query<T>(sql, p)).rows);

const item = (name: string, unitPrice: number, cost: number, qty: number) => ({ id: uid(), productId: null, name, detail: "", unitPrice, cost, qty, lineTotal: unitPrice * qty, modifiers: [] });
const sale = (shiftId: string, registerId: string, cashierId: string, receiptNo: number, items: ReturnType<typeof item>[], method = "tunai") => {
  const total = items.reduce((a, i) => a + i.lineTotal, 0);
  return { id: uid(), shiftId, registerId, receiptNo, cashierId, cashierName: "Kasir", createdAt: Date.now(), discountPercent: 0, subtotal: total, discount: 0, total, items, payment: { method, amount: total, tendered: method === "tunai" ? total : null, reference: method === "debit" ? "1234" : null } };
};

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db });
  seed = await seedKedaiPelita(db);
  outlet2 = await createOutlet(db, { tenantId: seed.tenantId, name: "Antang", code: "ANT", timezone: "Asia/Makassar" });
  const reg2 = await createRegister(db, { tenantId: seed.tenantId, outletId: outlet2, name: "Laci Antang", code: "A1" });
  regToken = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" })).token);
  reg2Token = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: outlet2, kind: "register", registerId: reg2 as string, name: "Tablet 2" })).token);
  ownerToken = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "HP" })).token);
  hpAuth = await userToken(app, ownerToken, seed.users.hendra, "9999");
  regOwnerAuth = await userToken(app, regToken, seed.users.hendra, "9999");
  cashierAuth = await userToken(app, ownerToken, seed.users.dimas, "1111");

  // Kedai Pelita: 2 Kopi Susu (44.000 tunai) + 3 Es Teh (24.000 debit); satu penjualan void (tidak dihitung); shift ditutup kurang 15.000
  const s1 = uid();
  const ds = { shiftId: s1, registerId: seed.registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now() - 3600_000, openingCash: 100000 };
  const a = sale(s1, seed.registerId, seed.users.dimas, 1, [item("Kopi Susu", 22000, 8000, 2)]);
  const b = sale(s1, seed.registerId, seed.users.dimas, 2, [item("Es Teh Manis", 8000, 2000, 3)], "debit");
  const v = sale(s1, seed.registerId, seed.users.dimas, 3, [item("Nasi Goreng", 28000, 11000, 9)]);
  const vreq = { id: uid(), transactionId: v.id, reason: "Salah input", requestedBy: seed.users.dimas, requestedByName: "Dimas Pratama", at: Date.now() };
  await push(regToken, [mut("shift.open", ds), mut("sale.create", a), mut("sale.create", b), mut("sale.create", v), mut("void.request", vreq)]);
  await app.request("/void/decide", { method: "POST", headers: { Authorization: `Bearer ${regToken}`, "Content-Type": "application/json", [AUTH]: regOwnerAuth }, body: JSON.stringify({ requestId: vreq.id, decision: "approve", auditId: uid(), receipt: "#3" }) });
  // satu permintaan void lain menunggu
  const w = sale(s1, seed.registerId, seed.users.dimas, 4, [item("Air Mineral", 5000, 2500, 1)]);
  await push(regToken, [mut("sale.create", w), mut("void.request", { id: uid(), transactionId: w.id, reason: "Retur barang", requestedBy: seed.users.dimas, requestedByName: "Dimas Pratama", at: Date.now() })]);
  // kas seharusnya 100.000 + 44.000 = 144.000 + 5.000 (Air) = 149.000; dihitung 134.000 → kurang 15.000
  await push(regToken, [mut("shift.close", { shiftId: s1, registerId: seed.registerId, closedAt: Date.now(), countedCash: 134000, expectedCash: 149000 })]);

  // Antang: 1 penjualan 30.000 hari ini, shift ditutup pas
  const s2 = uid();
  await push(reg2Token, [
    mut("shift.open", { shiftId: s2, registerId: reg2 as string, cashierId: seed.users.rina, cashierName: "Rina Lestari", label: "Siang", openedAt: Date.now() - 3600_000, openingCash: 0 }),
    mut("sale.create", sale(s2, reg2 as string, seed.users.rina, 1, [item("Latte", 30000, 9500, 1)])),
    mut("shift.close", { shiftId: s2, registerId: reg2 as string, closedAt: Date.now(), countedCash: 30000, expectedCash: 30000 }),
  ]);
});
afterAll(() => db.close());

describe("GET /reports/owner", () => {
  it("angka lintas gerai cocok hitungan tangan; void tidak dihitung; urut omzet", async () => {
    const res = await get(ownerToken);
    expect(res.status).toBe(200);
    const r = ownerReportSchema.parse(await res.json());
    expect(r.outlets.map((o) => o.name)).toEqual(["Kedai Pelita", "Antang"]); // 73.000 vs 30.000
    const [pelita, antang] = r.outlets;
    expect(pelita!.today).toMatchObject({ omzet: 44000 + 24000 + 5000, trx: 3, best: { name: "Es Teh Manis", qty: 3 }, cash: { count: 1, short: 15000, over: 0 } });
    expect(antang!.today).toMatchObject({ omzet: 30000, trx: 1, best: { name: "Latte", qty: 1 }, cash: { count: 0, short: 0, over: 0 } });
    expect(pelita!.week.omzet).toBe(73000);
  });

  it("peringatan: selisih kas kurang dan permintaan void menunggu", async () => {
    const r = ownerReportSchema.parse(await (await get(ownerToken)).json());
    expect(r.shortfalls).toEqual([{ outlet: "Kedai Pelita", cashier: "Dimas Pratama", amount: 15000 }]);
    expect(r.voids.filter((v) => v.status === "pending")).toHaveLength(1);
  });

  it("daftar void lintas gerai: item, metode, label struk, status; pemilik memutuskan void gerai lain dari HP", async () => {
    const r1 = ownerReportSchema.parse(await (await get(ownerToken)).json());
    const approved = r1.voids.find((v) => v.status === "approved")!;
    expect(approved).toMatchObject({ receipt: "#3", outlet: "Kedai Pelita", cashier: "Kasir", method: "tunai", total: 252000, items: "9× Nasi Goreng", reason: "Salah input" });
    expect(approved.decidedAt).not.toBeNull();
    const pending = r1.voids.find((v) => v.status === "pending")!;
    expect(pending).toMatchObject({ receipt: "#4", method: "tunai", items: "1× Air Mineral", reason: "Retur barang", decidedAt: null });

    // void di gerai Antang (perangkat laci Antang), diputuskan dari HP pemilik yang terikat ke Kedai Pelita
    const antangRow = (await q<{ id: string }>("SELECT t.id FROM transactions t WHERE t.outlet_id = $1 LIMIT 1", [outlet2]))[0]!;
    const vr = { id: uid(), transactionId: antangRow.id, reason: "Pesanan ganda", requestedBy: seed.users.rina, requestedByName: "Rina Lestari", at: Date.now() };
    await push(reg2Token, [mut("void.request", vr)]);
    const r2 = ownerReportSchema.parse(await (await get(ownerToken)).json());
    expect(r2.voids.find((v) => v.id === vr.id)).toMatchObject({ outlet: "Antang", status: "pending", items: "1× Latte" });

    const decide = (token: string, auth: string) => app.request("/void/decide", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", [AUTH]: auth }, body: JSON.stringify({ requestId: vr.id, decision: "reject", auditId: uid(), receipt: "#1" }) });
    expect((await decide(ownerToken, hpAuth)).status).toBe(200);
    const r3 = ownerReportSchema.parse(await (await get(ownerToken)).json());
    expect(r3.voids.find((v) => v.id === vr.id)).toMatchObject({ status: "rejected" });
    expect((await decide(regToken, regOwnerAuth)).status).toBe(404); // perangkat laci hanya memutuskan void gerainya sendiri
  });

  it("hanya perangkat pemilik; tanpa token ditolak", async () => {
    expect((await get(regToken)).status).toBe(403);
    expect((await app.request("/reports/owner")).status).toBe(401);
    expect((await get(ownerToken, null)).status).toBe(401); // perangkat pemilik tanpa bukti PIN
    expect((await get(ownerToken, "ngawur")).status).toBe(401);
    expect((await get(ownerToken, cashierAuth)).status).toBe(403); // token kasir tidak berlaku untuk laporan pemilik
  });

  it("tenant lain tidak ikut terhitung", async () => {
    await seedKedaiPelita(db); // tenant kedua dengan outlet bernama sama
    const r = ownerReportSchema.parse(await (await get(ownerToken)).json());
    expect(r.outlets).toHaveLength(2);
    expect(r.outlets.reduce((a, o) => a + o.today.omzet, 0)).toBe(103000);
    expect((await q("SELECT 1 FROM outlets")).length).toBe(2);
  });
});
