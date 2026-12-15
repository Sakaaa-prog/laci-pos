import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, shiftSummary, snapshotSchema, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let token: string;
let seq = 0;
const uid = () => crypto.randomUUID();

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db });
  seed = await seedKedaiPelita(db);
  const link = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" });
  const res = await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: link.token }) });
  token = ((await res.json()) as { deviceToken: string }).deviceToken;
});
afterAll(() => db.close());

const mut = (type: string, payload: unknown, id = uid()): MutationEnvelope => ({ id, seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
const push = async (mutations: MutationEnvelope[]) => {
  const res = await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
  return { status: res.status, body: (await res.json()) as { results: { id: string; status: string; reason?: string }[] } };
};

const shiftOpen = (shiftId: string, over = {}) => ({ shiftId, registerId: seed.registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 200000, ...over });
const sale = (shiftId: string, over: Record<string, unknown> = {}) => ({
  id: uid(), shiftId, registerId: seed.registerId, receiptNo: 1001, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now(),
  discountPercent: 0, subtotal: 44000, discount: 0, total: 44000,
  items: [{ id: uid(), productId: seed.products["Kopi Susu"]!, name: "Kopi Susu", detail: "Reguler · gula normal", unitPrice: 22000, qty: 2, lineTotal: 44000, modifiers: [{ groupName: "Ukuran", optionName: "Reguler", priceDelta: 0 }] }],
  payment: { method: "tunai", amount: 44000, tendered: 50000, reference: null },
  ...over,
});
const q = <T>(sql: string, p: unknown[] = []) => withTenant(db, seed.tenantId, async (tx) => (await tx.query<T>(sql, p)).rows);

describe("POST /sync/push", () => {
  const shiftId = uid();
  let s1: ReturnType<typeof sale>;

  it("menerapkan buka shift lalu penjualan tunai tepat sekali", async () => {
    s1 = sale(shiftId);
    const m1 = mut("shift.open", shiftOpen(shiftId));
    const m2 = mut("sale.create", s1);
    const r = await push([m1, m2]);
    expect(r.body.results.map((x) => x.status)).toEqual(["applied", "applied"]);
    expect(await q("SELECT id FROM transactions WHERE id = $1", [s1.id])).toHaveLength(1);
    const [row] = await q<{ total: number; business_date: string; flags: string[]; receipt_no: number }>("SELECT total, business_date::text, flags, receipt_no FROM transactions WHERE id = $1", [s1.id]);
    expect(row).toMatchObject({ total: 44000, flags: [], receipt_no: 1001 });
    expect(row?.business_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await q("SELECT qty FROM transaction_items WHERE transaction_id = $1", [s1.id])).toEqual([{ qty: 2 }]);
    expect(await q("SELECT method, tendered FROM payments WHERE transaction_id = $1", [s1.id])).toEqual([{ method: "tunai", tendered: 50000 }]);
  });

  it("idempoten: mengirim ulang mutasi yang sama tidak menggandakan data", async () => {
    const shift2 = uid();
    const m1 = mut("shift.open", shiftOpen(shift2, { cashierId: seed.users.rina, cashierName: "Rina Lestari" }));
    await push([m1]);
    const s = sale(shift2, { receiptNo: 1100 });
    const m = mut("sale.create", s);
    expect((await push([m])).body.results[0]?.status).toBe("applied");
    expect((await push([m])).body.results[0]?.status).toBe("duplicate");
    expect((await push([m, m])).body.results.map((x) => x.status)).toEqual(["duplicate", "duplicate"]);
    expect(await q("SELECT 1 FROM transactions WHERE id = $1", [s.id])).toHaveLength(1);
    expect(await q("SELECT 1 FROM transaction_items WHERE transaction_id = $1", [s.id])).toHaveLength(1);
  });

  it("menandai total yang tidak cocok tetapi tetap menerima penjualan", async () => {
    const [open] = await q<{ id: string }>("SELECT id FROM shifts LIMIT 1");
    const bad = sale(open!.id, { receiptNo: 1200, total: 40000, payment: { method: "tunai", amount: 40000, tendered: 50000, reference: null } });
    expect((await push([mut("sale.create", bad)])).body.results[0]?.status).toBe("applied");
    const [row] = await q<{ flags: string[] }>("SELECT flags FROM transactions WHERE id = $1", [bad.id]);
    expect(row?.flags).toContain("total_mismatch");
  });

  it("menandai nomor struk ganda dan tetap menerima", async () => {
    const [open] = await q<{ id: string }>("SELECT id FROM shifts LIMIT 1");
    const dup = sale(open!.id, { receiptNo: 1001 });
    expect((await push([mut("sale.create", dup)])).body.results[0]?.status).toBe("applied");
    expect((await q<{ flags: string[] }>("SELECT flags FROM transactions WHERE id = $1", [dup.id]))[0]?.flags).toContain("receipt_no_duplicate");
  });

  it("menolak payload tidak valid, laci salah, tipe tidak dikenal, dan versi baru (kas untuk shift hilang diterima)", async () => {
    const [open] = await q<{ id: string }>("SELECT id FROM shifts LIMIT 1");
    const r = await push([
      mut("sale.create", { id: "bukan-uuid" }),
      mut("sale.create", sale(open!.id, { registerId: uid() })),
      mut("cash.movement", { id: uid(), shiftId: uid(), registerId: seed.registerId, direction: "out", amount: 5000, note: "Es batu", at: Date.now() }),
      mut("tipe.aneh", {}),
      { ...mut("audit.log", {}), schemaVersion: 99 },
    ]);
    expect(r.body.results.map((x) => x.reason)).toEqual(["payload_invalid", "register_mismatch", undefined, "unknown_type", "schema_version_unsupported"]);
    // ditolak yang sama dikirim ulang: tetap rejected dengan alasan yang sama
    const again = mut("tipe.aneh", {});
    await push([again]);
    expect((await push([again])).body.results[0]).toMatchObject({ status: "rejected", reason: "unknown_type" });
  });

  it("penjualan dengan shift hilang tetap diterima: shift pengganti tertutup, ditandai, dan masuk audit", async () => {
    const lost = uid();
    const s = sale(lost, { receiptNo: 1400 });
    const r = await push([mut("sale.create", s)]);
    expect(r.body.results[0]?.status).toBe("applied");
    expect((await q<{ flags: string[]; shift_id: string }>("SELECT flags, shift_id FROM transactions WHERE id = $1", [s.id]))[0]).toMatchObject({ flags: ["shift_missing"], shift_id: lost });
    expect((await q<{ conflict: boolean; closed: boolean; opening_cash: number }>("SELECT conflict, closed_at IS NOT NULL AS closed, opening_cash FROM shifts WHERE id = $1", [lost]))[0]).toEqual({ conflict: true, closed: true, opening_cash: 0 });
    // penjualan berikutnya di shift yatim yang sama memakai shift pengganti itu
    const s2 = sale(lost, { receiptNo: 1401 });
    expect((await push([mut("sale.create", s2)])).body.results[0]?.status).toBe("applied");
    expect(await q("SELECT 1 FROM shifts WHERE id = $1", [lost])).toHaveLength(1);
    const audit = await q<{ meta: { receipt: string; reason: string } }>("SELECT meta FROM audit_log WHERE action = 'sale_review' AND meta->>'receipt' = '#1400'");
    expect(audit).toHaveLength(1);
    expect(audit[0]?.meta.reason).toBe("shift_missing");
    // tidak mengganggu shift aktif laci
    expect((await push([mut("shift.open", shiftOpen(uid(), { cashierId: seed.users.rina, cashierName: "Rina Lestari" }))])).body.results[0]?.status).toBe("applied");
  });

  it("penjualan setelah shiftnya ditutup tetap diterima dan ditandai shift_closed", async () => {
    const sh = uid();
    const t0 = Date.now() - 60_000;
    await push([mut("shift.open", shiftOpen(sh, { cashierId: seed.users.rina, cashierName: "Rina Lestari", openedAt: t0 - 1000 }))]);
    await push([mut("shift.close", { shiftId: sh, registerId: seed.registerId, closedAt: t0, countedCash: 200000, expectedCash: 200000 })]);
    const s = sale(sh, { receiptNo: 1500, createdAt: t0 + 30_000 });
    expect((await push([mut("sale.create", s)])).body.results[0]?.status).toBe("applied");
    expect((await q<{ flags: string[] }>("SELECT flags FROM transactions WHERE id = $1", [s.id]))[0]?.flags).toEqual(["shift_closed"]);
    expect(await q("SELECT 1 FROM audit_log WHERE action = 'sale_review' AND meta->>'receipt' = '#1500' AND meta->>'reason' = 'shift_closed'")).toHaveLength(1);
  });

  it("shift kedua di laci yang sama diterima tetapi ditandai bentrok", async () => {
    const extra = uid();
    expect((await push([mut("shift.open", shiftOpen(extra, { cashierId: seed.users.rina, cashierName: "Rina Lestari" }))])).body.results[0]?.status).toBe("applied");
    expect((await q<{ conflict: boolean }>("SELECT conflict FROM shifts WHERE id = $1", [extra]))[0]?.conflict).toBe(true);
  });

  it("log audit masuk, idempoten, dan tidak bisa diubah atau dihapus", async () => {
    const a = { id: uid(), actorId: seed.users.dimas, actorName: "Dimas Pratama", action: "login", meta: {}, at: Date.now() };
    await push([mut("audit.log", a)]);
    expect(await q("SELECT 1 FROM audit_log WHERE id = $1", [a.id])).toHaveLength(1);
    await expect(db.query("UPDATE audit_log SET action = 'x' WHERE id = $1", [a.id])).rejects.toThrow(/hanya-tambah/);
    await expect(db.query("DELETE FROM audit_log WHERE id = $1", [a.id])).rejects.toThrow(/hanya-tambah/);
  });

  it("transaksi tidak bisa diubah (selain status) atau dihapus", async () => {
    await expect(db.query("UPDATE transactions SET total = 1 WHERE id = $1", [s1.id])).rejects.toThrow(/tidak dapat diubah/);
    await expect(db.query("DELETE FROM transactions WHERE id = $1", [s1.id])).rejects.toThrow(/hanya-tambah/);
  });

  it("memerlukan token perangkat dan perangkat pemilik tidak boleh mengirim penjualan", async () => {
    expect((await app.request("/sync/push", { method: "POST", body: "{}" })).status).toBe(401);
    const owner = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "HP" });
    const act = await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: owner.token }) });
    const ownerToken = ((await act.json()) as { deviceToken: string }).deviceToken;
    const [open] = await q<{ id: string }>("SELECT id FROM shifts LIMIT 1");
    const res = await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations: [mut("sale.create", sale(open!.id, { receiptNo: 1400 }))] }) });
    expect(((await res.json()) as { results: { reason: string }[] }).results[0]?.reason).toBe("register_mismatch");
  });

  it("snapshot memuat nomor struk terakhir laci dan jumlah laci outlet", async () => {
    const snap = snapshotSchema.parse(await (await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${token}` } })).json());
    expect(snap.register?.lastReceiptNo).toBeGreaterThanOrEqual(1001);
    expect(snap.outlet.registerCount).toBe(1);
  });
});

describe("penjualan non-tunai", () => {
  it("menyimpan referensi, dan kasir yang mengonfirmasi QRIS (mutasi lama tanpa confirmedBy memakai kasir transaksi)", async () => {
    const [open] = await q<{ id: string }>("SELECT id FROM shifts LIMIT 1");
    const s = sale(open!.id, { receiptNo: 1300, payment: { method: "qris", amount: 44000, tendered: null, reference: null, providerRef: "mock-abc" } });
    const d = sale(open!.id, { receiptNo: 1301, payment: { method: "debit", amount: 44000, tendered: null, reference: "4821" } });
    expect((await push([mut("sale.create", s), mut("sale.create", d)])).body.results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect(await q("SELECT method, reference, provider_ref FROM payments WHERE transaction_id = $1", [s.id])).toEqual([{ method: "qris", reference: null, provider_ref: "mock-abc" }]);
    expect(await q("SELECT method, reference FROM payments WHERE transaction_id = $1", [d.id])).toEqual([{ method: "debit", reference: "4821" }]);
    // QRIS lama tanpa confirmedBy: kasir transaksi; debit: tidak ada pengonfirmasi.
    const [row] = await q<{ confirmed_by: string | null; confirmed_by_name: string | null }>("SELECT confirmed_by, confirmed_by_name FROM payments WHERE transaction_id = $1", [s.id]);
    expect(row!.confirmed_by).toBe(s.cashierId);
    expect(row!.confirmed_by_name).toBe(s.cashierName);
    expect((await q("SELECT confirmed_by FROM payments WHERE transaction_id = $1", [d.id]))[0]).toEqual({ confirmed_by: null });
    const e = sale(open!.id, { receiptNo: 1302, payment: { method: "qris", amount: 44000, tendered: null, reference: null, confirmedBy: { id: seed.users.rina, name: "Rina Lestari" } } });
    expect((await push([mut("sale.create", e)])).body.results.map((r) => r.status)).toEqual(["applied"]);
    expect((await q<{ confirmed_by_name: string }>("SELECT confirmed_by_name FROM payments WHERE transaction_id = $1", [e.id]))[0]!.confirmed_by_name).toBe("Rina Lestari");
  });
});

describe("shift.close dan cash.movement", () => {
  it("server menghitung saldo seharusnya sama dengan klien, termasuk void dan non-tunai", async () => {
    const sid = uid();
    const reg = { registerId: seed.registerId };
    const closeShiftOpen = mut("shift.open", shiftOpen(sid, { openingCash: 100000 }));
    // shift lain di laci yang sama masih terbuka dari tes sebelumnya: terima sebagai bentrok
    const t1 = sale(sid, { receiptNo: 2001 });
    const t2 = sale(sid, { receiptNo: 2002, payment: { method: "qris", amount: 44000, tendered: null, reference: null, providerRef: "mock-x" } });
    const t3 = sale(sid, { receiptNo: 2003 });
    const r = await push([
      closeShiftOpen,
      mut("sale.create", t1),
      mut("sale.create", t2),
      mut("sale.create", t3),
      mut("cash.movement", { id: uid(), shiftId: sid, ...reg, direction: "in", amount: 30000, note: "Tambah receh", at: Date.now() }),
      mut("cash.movement", { id: uid(), shiftId: sid, ...reg, direction: "out", amount: 12000, note: "Beli es", at: Date.now() }),
    ]);
    expect(r.body.results.every((x) => x.status === "applied")).toBe(true);
    await withTenant(db, seed.tenantId, (tx) => tx.query("UPDATE transactions SET status = 'void', voided_at = now() WHERE id = $1", [t3.id]));
    const clientExpected = shiftSummary(100000, [{ method: "tunai", total: 44000, status: "completed" }, { method: "qris", total: 44000, status: "completed" }, { method: "tunai", total: 44000, status: "void" }], [{ direction: "in", amount: 30000 }, { direction: "out", amount: 12000 }]).expected;
    expect(clientExpected).toBe(162000);
    const close = mut("shift.close", { shiftId: sid, ...reg, closedAt: Date.now(), countedCash: 160000, expectedCash: clientExpected });
    expect((await push([close])).body.results[0]?.status).toBe("applied");
    const [row] = await q<{ expected_cash: string; counted_cash: string; variance: string; closed_at: string }>("SELECT expected_cash, counted_cash, variance, closed_at FROM shifts WHERE id = $1", [sid]);
    expect(Number(row?.expected_cash)).toBe(clientExpected);
    expect(Number(row?.variance)).toBe(-2000);
    expect(row?.closed_at).not.toBeNull();
    // kirim ulang = duplikat; tutup lagi dengan id mutasi lain ditolak
    expect((await push([close])).body.results[0]?.status).toBe("duplicate");
    const again = (await push([mut("shift.close", { shiftId: sid, ...reg, closedAt: Date.now(), countedCash: 1, expectedCash: 1 })])).body.results[0];
    expect(again).toMatchObject({ status: "rejected", reason: "shift_already_closed" });
  });
});

describe("diskon persen", () => {
  const shiftId = uid();
  it("menerima persen sembarang bila total cocok dan menandai total yang tidak cocok tanpa menolak", async () => {
    await push([mut("shift.open", shiftOpen(shiftId))]);
    const ok = sale(shiftId, { receiptNo: 3001, discountPercent: 15, subtotal: 44000, discount: 6600, total: 37400, payment: { method: "tunai", amount: 37400, tendered: 40000, reference: null } });
    const bad = sale(shiftId, { receiptNo: 3002, discountPercent: 15, subtotal: 44000, discount: 4400, total: 39600, payment: { method: "tunai", amount: 39600, tendered: 40000, reference: null } });
    const r = await push([mut("sale.create", ok), mut("sale.create", bad)]);
    expect(r.body.results.map((x) => x.status)).toEqual(["applied", "applied"]);
    expect(await q("SELECT discount_percent, discount, total, flags FROM transactions WHERE id = $1", [ok.id])).toEqual([{ discount_percent: 15, discount: 6600, total: 37400, flags: [] }]);
    expect(await q<{ flags: string[] }>("SELECT flags FROM transactions WHERE id = $1", [bad.id])).toEqual([{ flags: ["total_mismatch"] }]);
  });
  it("menolak persen di luar 0 sampai 100", async () => {
    const r = await push([mut("sale.create", sale(shiftId, { receiptNo: 3003, discountPercent: 101 }))]);
    expect(r.body.results[0]?.status).toBe("rejected");
  });
});

describe("harga modal dihapus", () => {
  it("kolom cost tidak ada lagi di products dan transaction_items", async () => {
    const r = await db.query<{ table_name: string }>("SELECT table_name FROM information_schema.columns WHERE column_name = 'cost' AND table_name IN ('products','transaction_items')");
    expect(r.rows).toEqual([]);
  });
});
