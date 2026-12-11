import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, monthlyReportSchema, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { createOutlet, createRegister, linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let regToken: string;
let ownerToken: string;
let reg2Token: string;
let seq = 0;
let ownerAuth = "";
let hpAuth = "";
let cashierAuth = "";
const uid = () => crypto.randomUUID();
const activate = async (token: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })).json()) as { deviceToken: string }).deviceToken;
const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
const push = (token: string, mutations: MutationEnvelope[]) => app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
const monthly = async (token: string | null, auth: string | null = ownerAuth) => {
  const res = await app.request("/reports/monthly", { headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(auth ? { [AUTH]: auth } : {}) } });
  return { status: res.status, body: (await res.json()) as unknown };
};
const sale = (shiftId: string, registerId: string, cashierId: string, receiptNo: number, total: number, createdAt: number) => ({
  id: uid(), shiftId, registerId, receiptNo, cashierId, cashierName: "Kasir", createdAt, discountPercent: 0, subtotal: total, discount: 0, total,
  items: [{ id: uid(), productId: null, name: "Produk", detail: "", unitPrice: total, qty: 1, lineTotal: total, modifiers: [] }],
  payment: { method: "tunai", amount: total, tendered: total, reference: null },
});
/** Tengah hari WITA pada tanggal tertentu tahun ini (aman dari batas hari di zona waktu mana pun). */
const year = new Date().getUTCFullYear();
const on = (month: number, day: number) => Date.UTC(year, month - 1, day, 4, 0, 0);

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db });
  seed = await seedKedaiPelita(db);
  const outlet2 = await createOutlet(db, { tenantId: seed.tenantId, name: "Antang", code: "ANT", timezone: "Asia/Makassar" });
  const reg2 = await createRegister(db, { tenantId: seed.tenantId, outletId: outlet2, name: "Laci Antang", code: "A1" });
  regToken = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" })).token);
  reg2Token = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: outlet2, kind: "register", registerId: reg2 as string, name: "Tablet 2" })).token);
  ownerToken = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "HP" })).token);

  ownerAuth = await userToken(app, regToken, seed.users.hendra, "9999");
  hpAuth = await userToken(app, ownerToken, seed.users.hendra, "9999");
  cashierAuth = await userToken(app, regToken, seed.users.dimas, "1111");
  const s1 = uid();
  const s2 = uid();
  const open = (id: string, registerId: string) => mut("shift.open", { shiftId: id, registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 0 });
  const a = sale(s1, seed.registerId, seed.users.dimas, 1, 10_200_000, on(1, 10));
  const b = sale(s1, seed.registerId, seed.users.dimas, 2, 4_000_000, on(3, 5));
  const c = sale(s1, seed.registerId, seed.users.dimas, 3, 6_300_000, on(3, 20));
  const v = sale(s1, seed.registerId, seed.users.dimas, 4, 9_000_000, on(3, 21)); // void, tidak dihitung
  const old = sale(s1, seed.registerId, seed.users.dimas, 5, 7_000_000, Date.UTC(year - 1, 5, 15, 4)); // tahun lalu
  const vreq = { id: uid(), transactionId: v.id, reason: "Salah", requestedBy: seed.users.dimas, requestedByName: "Dimas Pratama", at: Date.now() };
  await push(regToken, [open(s1, seed.registerId), ...[a, b, c, v, old].map((x) => mut("sale.create", x)), mut("void.request", vreq)]);
  await app.request("/void/decide", { method: "POST", headers: { Authorization: `Bearer ${regToken}`, "Content-Type": "application/json", [AUTH]: ownerAuth }, body: JSON.stringify({ requestId: vreq.id, decision: "approve", auditId: uid(), receipt: "#3" }) });
  // gerai lain
  await push(reg2Token, [open(s2, reg2 as string), mut("sale.create", sale(s2, reg2 as string, seed.users.dimas, 1, 1_000_000, on(3, 7)))]);
});
afterAll(() => db.close());

describe("GET /reports/monthly", () => {
  it("12 bulan tahun berjalan dari transaksi; void dan tahun lalu tidak dihitung; perangkat laci hanya gerainya", async () => {
    const r = await monthly(regToken);
    expect(r.status).toBe(200);
    const m = monthlyReportSchema.parse(r.body);
    expect(m.year).toBe(year);
    expect(m.months).toEqual([10_200_000, 0, 10_300_000, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("HP pemilik menjumlahkan semua gerai", async () => {
    const m = monthlyReportSchema.parse((await monthly(ownerToken, hpAuth)).body);
    expect(m.months[2]).toBe(11_300_000);
  });

  it("bulan berjalan otomatis ikut bertambah saat ada penjualan baru", async () => {
    const before = monthlyReportSchema.parse((await monthly(regToken)).body);
    const sid = uid();
    await push(regToken, [
      mut("shift.open", { shiftId: sid, registerId: seed.registerId, cashierId: seed.users.rina, cashierName: "Rina", label: "Siang", openedAt: Date.now(), openingCash: 0 }),
      mut("sale.create", sale(sid, seed.registerId, seed.users.rina, 100, 25_000, Date.now())),
    ]);
    const after = monthlyReportSchema.parse((await monthly(regToken)).body);
    const i = after.currentMonth - 1;
    expect(after.months[i]! - before.months[i]!).toBe(25_000);
    expect(after.months.filter((_, k) => k !== i)).toEqual(before.months.filter((_, k) => k !== i));
  });

  it("menolak tanpa token perangkat, tanpa bukti PIN, dengan token kasir, dan dengan token milik perangkat lain", async () => {
    expect((await monthly(null)).status).toBe(401);
    expect((await monthly(regToken, null)).status).toBe(401);
    expect((await monthly(regToken, cashierAuth)).status).toBe(403);
    expect((await monthly(regToken, hpAuth)).status).toBe(401);
  });
});

describe("batas bulan dan tahun di zona WITA (transaksi 23:30 dan 00:30)", () => {
  it("23:30 WITA masuk bulan itu, 00:30 WITA masuk bulan berikutnya; 00:30 WITA 1 Januari milik tahun baru; jumlah = transaksi non-void", async () => {
    const before = monthlyReportSchema.parse((await monthly(regToken)).body);
    const sid = uid();
    const rows = [
      [1, 31, 15, 30, 1_000], // 23:30 WITA 31 Jan -> Januari
      [1, 31, 16, 30, 2_000], // 00:30 WITA 1 Feb -> Februari
      [2, 28, 15, 30, 4_000], // 23:30 WITA 28 Feb -> Februari
      [2, 28, 16, 30, 8_000], // 00:30 WITA 1 Mar -> Maret
      [12, 31, 15, 30, 16_000], // 23:30 WITA 31 Des -> Desember
    ] as const;
    const sales = rows.map(([m, d, hh, mm, total], i) => sale(sid, seed.registerId, seed.users.rina, 200 + i, total, Date.UTC(year, m - 1, d, hh, mm)));
    sales.push(sale(sid, seed.registerId, seed.users.rina, 300, 32_000, Date.UTC(year - 1, 11, 31, 16, 30))); // 00:30 WITA 1 Jan tahun ini -> Januari
    sales.push(sale(sid, seed.registerId, seed.users.rina, 301, 64_000, Date.UTC(year, 11, 31, 16, 30))); // 00:30 WITA 1 Jan tahun depan -> tidak dihitung
    await push(regToken, [mut("shift.open", { shiftId: sid, registerId: seed.registerId, cashierId: seed.users.rina, cashierName: "Rina", label: "Siang", openedAt: Date.now(), openingCash: 0 }), ...sales.map((x) => mut("sale.create", x))]);
    const after = monthlyReportSchema.parse((await monthly(regToken)).body);
    const delta = after.months.map((v, i) => v - before.months[i]!);
    expect(delta).toEqual([1_000 + 32_000, 2_000 + 4_000, 8_000, 0, 0, 0, 0, 0, 0, 0, 0, 16_000]);
    // jumlah laporan = jumlah transaksi non-void tahun ini di basis data (tanggal bisnis WITA)
    const total = (await db.query<{ s: string }>("SELECT COALESCE(sum(total),0) AS s FROM transactions WHERE status <> 'void' AND outlet_id = $1 AND extract(year FROM business_date) = $2", [seed.outletId, year])).rows[0]!.s;
    expect(after.months.reduce((a, b) => a + b, 0)).toBe(Number(total));
  });
});
