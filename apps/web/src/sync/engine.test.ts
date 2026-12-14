import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MutationEnvelope, PushResult } from "@laci/shared";
import { LaciDB, type ShiftRow } from "../db/schema";
import { createSale, receiptLabel } from "../features/jual/sales";
import { addCashMovement, closeShift, openShift, summarizeShift } from "../features/shift/shift";
import type { Api } from "./api";
import { flush } from "./engine";

let db: LaciDB;
const user = { id: "00000000-0000-4000-8000-000000000001", name: "Dimas Pratama", role: "cashier" as const, pinSalt: "s", pinHash: "h", active: true, pinUnlockedAt: null, schedule: { label: "Pagi 07:00–15:00", startMinute: 420, endMinute: 900 } };
const REG = "00000000-0000-4000-8000-0000000000aa";
const line = { key: "p|", productId: "00000000-0000-4000-8000-0000000000bb", name: "Es Teh Manis", detail: "", unit: 8000, qty: 2, modifiers: [] };

const fakeApi = (handler: (m: MutationEnvelope[]) => Promise<PushResult[]>): Api => ({ activate: vi.fn(), snapshot: vi.fn(), createQris: vi.fn(), ownerReport: vi.fn(), monthlyReport: vi.fn(), pull: vi.fn(), menuList: vi.fn(), pinLogin: vi.fn(), authLogout: vi.fn(), voidDecide: vi.fn(), menuSave: vi.fn(), userCreate: vi.fn(), userUpdate: vi.fn(), userUnlock: vi.fn(), pushKey: vi.fn(), pushSubscribe: vi.fn(), pushUnsubscribe: vi.fn(), push: vi.fn(handler) } as unknown as Api);
const ok = (ms: MutationEnvelope[]): PushResult[] => ms.map((m) => ({ id: m.id, status: "applied" }));

async function sale(shift: ShiftRow) {
  return createSale(db, { shift, cashier: user, cart: [line], discountPercent: 0, payment: { method: "tunai", tendered: 20000, reference: null } });
}

beforeEach(() => {
  db = new LaciDB(`uji-${Math.random()}`);
});

describe("createSale", () => {
  it("menyimpan transaksi dan mutasi sale.create bersamaan dengan nomor struk berurutan", async () => {
    const shift = await openShift(db, user, REG, 200000);
    const a = await sale(shift);
    const b = await sale(shift);
    expect([a.receiptNo, b.receiptNo]).toEqual([1, 2]);
    expect(a).toMatchObject({ subtotal: 16000, discount: 0, total: 16000, sync: "pending", status: "completed" });
    expect(a.items[0]).toMatchObject({ unitPrice: 8000, qty: 2, lineTotal: 16000 });
    const types = (await db.outbox.orderBy("seq").toArray()).map((o) => o.type);
    expect(types).toEqual(["shift.open", "audit.log", "sale.create", "sale.create"]);
  });

  it("nomor struk melanjutkan penghitung dari snapshot", async () => {
    await db.meta.put({ key: "receiptCounter", value: 1030 });
    const shift = await openShift(db, user, REG, 0);
    expect((await sale(shift)).receiptNo).toBe(1031);
  });

  it("label nomor memakai awalan laci hanya bila lebih dari satu laci", () => {
    expect(receiptLabel(1031, "L2", 1)).toBe("#1031");
    expect(receiptLabel(1031, "L2", 3)).toBe("L2-#1031");
  });
});

describe("harga snapshot dan diskon", () => {
  it("struk lama tidak berubah setelah harga produk diubah", async () => {
    await db.products.put({ id: line.productId, categoryId: "c", name: "Es Teh Manis", price: 8000, sort: 1, barcode: null, sku: null, active: true } as never);
    const shift = await openShift(db, user, REG, 0);
    const tx = await sale(shift);
    await db.products.update(line.productId, { price: 12000 });
    const saved = await db.transactions.get(tx.id);
    expect(saved?.total).toBe(16000);
    expect(saved?.items[0]?.unitPrice).toBe(8000);
  });
  it("diskon 10% tersimpan dan dikirim bersama penjualan", async () => {
    const shift = await openShift(db, user, REG, 0);
    const tx = await createSale(db, { shift, cashier: user, cart: [line], discountPercent: 10, payment: { method: "tunai", tendered: 20000, reference: null } });
    expect(tx).toMatchObject({ subtotal: 16000, discount: 1600, total: 14400, discountPercent: 10 });
    const m = (await db.outbox.toArray()).find((o) => o.type === "sale.create")!.payload as { discount: number; total: number };
    expect([m.discount, m.total]).toEqual([1600, 14400]);
  });
});

describe("openShift", () => {
  it("menolak shift kedua di laci yang sama dan mencatat audit", async () => {
    await openShift(db, user, REG, 200000);
    await expect(openShift(db, { ...user, id: "00000000-0000-4000-8000-000000000002" }, REG, 0)).rejects.toThrow();
    expect((await db.audit.toArray()).map((a) => a.action)).toEqual(["shift_open"]);
  });
});

describe("kas dan tutup shift", () => {
  it("ringkasan lokal, tutup shift, dan antrean mutasi", async () => {
    const shift = await openShift(db, user, REG, 200000);
    await sale(shift);
    await addCashMovement(db, { shift, user, direction: "in", amount: 50000, note: "" });
    await addCashMovement(db, { shift, user, direction: "out", amount: 20000, note: "Beli es batu" });
    const { summary, movements } = await summarizeShift(db, shift);
    expect(summary).toMatchObject({ tunai: 16000, cashIn: 50000, cashOut: -20000, expected: 246000 });
    expect(movements.map((m) => m.note).sort()).toEqual(["Beli es batu", "Kas masuk"]); // dua gerakan dalam milidetik yang sama: urutan antarpasangan tidak ditentukan
    const text = await closeShift(db, user, shift, 240000);
    expect(text).toBe("Selisih kurang Rp6.000 dari saldo seharusnya");
    const closed = await db.shifts.get(shift.id);
    expect(closed).toMatchObject({ countedCash: 240000, expectedCash: 246000 });
    expect(closed?.closedAt).not.toBeNull();
    const types = (await db.outbox.toArray()).map((o) => o.type);
    expect(types.filter((t) => t === "cash.movement")).toHaveLength(2);
    expect(types).toContain("shift.close");
    const audit = (await db.audit.toArray()).map((a) => a.action);
    expect(audit).toEqual(expect.arrayContaining(["cash_in", "cash_out", "shift_close"]));
  });
});

describe("flush", () => {
  it("mengirim berurutan, mengosongkan antrean, dan menandai transaksi tersinkron", async () => {
    const shift = await openShift(db, user, REG, 1000);
    const tx = await sale(shift);
    const seen: string[] = [];
    const api = fakeApi(async (ms) => {
      seen.push(...ms.map((m) => m.type));
      return ok(ms);
    });
    const r = await flush(db, api);
    expect(r).toEqual({ sent: 3, rejected: 0, failed: false });
    expect(seen).toEqual(["shift.open", "audit.log", "sale.create"]);
    expect(await db.outbox.count()).toBe(0);
    expect((await db.transactions.get(tx.id))?.sync).toBe("synced");
  });

  it("galat jaringan menyisakan semua mutasi; percobaan berikutnya berhasil tanpa duplikasi", async () => {
    const shift = await openShift(db, user, REG, 1000);
    await sale(shift);
    const down = fakeApi(() => Promise.reject(new TypeError("offline")));
    expect((await flush(db, down)).failed).toBe(true);
    expect(await db.outbox.count()).toBe(3);
    const sent: string[] = [];
    await flush(db, fakeApi(async (ms) => (sent.push(...ms.map((m) => m.id)), ok(ms))));
    expect(new Set(sent).size).toBe(3);
    expect(await db.outbox.count()).toBe(0);
  });

  it("duplikat dari server dianggap selesai", async () => {
    const shift = await openShift(db, user, REG, 1000);
    const tx = await sale(shift);
    await flush(db, fakeApi(async (ms) => ms.map((m) => ({ id: m.id, status: "duplicate" as const }))));
    expect(await db.outbox.count()).toBe(0);
    expect((await db.transactions.get(tx.id))?.sync).toBe("synced");
  });

  it("mutasi ditolak masuk tabel rejected dan transaksinya ditandai", async () => {
    const shift = await openShift(db, user, REG, 1000);
    const tx = await sale(shift);
    await flush(db, fakeApi(async (ms) => ms.map((m) => (m.type === "sale.create" ? { id: m.id, status: "rejected" as const, reason: "shift_not_found" } : { id: m.id, status: "applied" as const }))));
    expect(await db.outbox.count()).toBe(0);
    expect((await db.rejected.toArray())[0]).toMatchObject({ type: "sale.create", reason: "shift_not_found" });
    expect((await db.transactions.get(tx.id))?.sync).toBe("rejected");
  });

  it("hanya satu pengiriman berjalan pada satu waktu", async () => {
    const shift = await openShift(db, user, REG, 1000);
    await sale(shift);
    let calls = 0;
    const api = fakeApi(async (ms) => {
      calls++;
      await new Promise((r) => setTimeout(r, 20));
      return ok(ms);
    });
    await Promise.all([flush(db, api), flush(db, api), flush(db, api)]);
    expect(calls).toBe(1);
  });
});
