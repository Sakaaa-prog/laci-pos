import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PULL_OVERLAP_MS, type PullResponse } from "@laci/shared";
import { LaciDB, type TxRow } from "../db/schema";
import type { Api } from "./api";
import { applyPull, pruneOld, pullChanges } from "./pull";

const u = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
let db: LaciDB;
const empty = (over: Partial<PullResponse> = {}): PullResponse => ({ cursor: 1000, more: false, transactions: [], voidRequests: [], shifts: [], cashMovements: [], audit: [], ...over });
const stx = (n: number, over: Partial<PullResponse["transactions"][number]> = {}): PullResponse["transactions"][number] => ({
  id: u(n), shiftId: u(50), registerId: u(60), receiptNo: n, cashierId: u(70), cashierName: "Rina Lestari", createdAt: Date.now(), discountPercent: 0, subtotal: 8000, discount: 0, total: 8000, status: "completed", method: "tunai", reference: null, tendered: 10000,
  items: [{ id: u(n + 100), productId: null, name: "Es Teh Manis", detail: "", unitPrice: 8000, qty: 1, lineTotal: 8000, modifiers: [] }], ...over,
});
const vreq = (over: Partial<PullResponse["voidRequests"][number]> = {}): PullResponse["voidRequests"][number] => ({ id: u(80), transactionId: u(1), reason: "Salah input", requestedBy: u(70), requestedByName: "Rina Lestari", requestedAt: 1, status: "pending", decidedBy: null, decidedByName: null, decidedAt: null, ...over });

beforeEach(async () => {
  db = new LaciDB(`laci-test-${Math.random()}`);
  await db.meta.put({ key: "device", value: { token: "t", id: u(99), kind: "register", name: "Tablet" } });
});

describe("applyPull", () => {
  it("menambah transaksi, shift, kas, permintaan void, dan audit dari perangkat lain; ulang idempoten", async () => {
    const r = empty({
      transactions: [stx(1)],
      shifts: [{ id: u(50), userId: u(70), userName: "Rina Lestari", label: "Siang", registerId: u(60), openedAt: 5, closedAt: null, openingCash: 100000, countedCash: null, expectedCash: null }],
      cashMovements: [{ id: u(90), shiftId: u(50), direction: "out", amount: 5000, note: "Es", at: 6 }],
      voidRequests: [vreq()],
      audit: [{ id: u(91), at: 7, actorId: u(70), actorName: "Rina Lestari", action: "login", meta: {} }, { id: u(92), at: 8, actorId: null, actorName: "?", action: "aksi_baru", meta: {} }],
    });
    await applyPull(db, r);
    await applyPull(db, r);
    expect(await db.transactions.count()).toBe(1);
    expect(await db.transactions.get(u(1))).toMatchObject({ sync: "synced", total: 8000, cashierName: "Rina Lestari", method: "tunai" });
    expect(await db.shifts.get(u(50))).toMatchObject({ userName: "Rina Lestari", closedAt: null, openingCash: 100000 });
    expect(await db.cashMovements.count()).toBe(1);
    expect(await db.voidRequests.get(u(80))).toMatchObject({ status: "pending", reason: "Salah input" });
    expect((await db.audit.toArray()).map((a) => a.id)).toEqual([u(91)]);
  });

  it("keputusan void dari perangkat lain: transaksi menjadi void dan permintaan disetujui; tidak mundur", async () => {
    await applyPull(db, empty({ transactions: [stx(1)], voidRequests: [vreq()] }));
    await applyPull(db, empty({ transactions: [stx(1, { status: "void" })], voidRequests: [vreq({ status: "approved", decidedBy: u(71), decidedByName: "Hendra Wijaya", decidedAt: 9 })] }));
    expect(await db.transactions.get(u(1))).toMatchObject({ status: "void" });
    expect(await db.voidRequests.get(u(80))).toMatchObject({ status: "approved", decidedByName: "Hendra Wijaya", decidedAt: 9 });
    // tarikan basi (status lama) tidak membatalkan keputusan
    await applyPull(db, empty({ transactions: [stx(1)], voidRequests: [vreq()] }));
    expect(await db.transactions.get(u(1))).toMatchObject({ status: "void" });
    expect(await db.voidRequests.get(u(80))).toMatchObject({ status: "approved" });
  });

  it("penjualan lokal yang masih tertunda tidak tersentuh; shift lokal hanya ditutup, tidak dibuka lagi", async () => {
    const local: TxRow = { ...stx(2), sync: "pending", items: stx(2).items };
    await db.transactions.add(local);
    await db.shifts.add({ id: u(50), userId: u(70), userName: "Rina", label: "Siang", registerId: u(60), openedAt: 5, closedAt: null, openingCash: 1 });
    await applyPull(db, empty({ transactions: [stx(2, { total: 123 })], shifts: [{ id: u(50), userId: u(70), userName: "Rina", label: "Siang", registerId: u(60), openedAt: 5, closedAt: 99, openingCash: 1, countedCash: 50, expectedCash: 60 }] }));
    expect(await db.transactions.get(u(2))).toMatchObject({ sync: "pending", total: 8000 });
    expect(await db.shifts.get(u(50))).toMatchObject({ closedAt: 99, countedCash: 50, expectedCash: 60 });
    await applyPull(db, empty({ shifts: [{ id: u(50), userId: u(70), userName: "Rina", label: "Siang", registerId: u(60), openedAt: 5, closedAt: null, openingCash: 1, countedCash: null, expectedCash: null }] }));
    expect((await db.shifts.get(u(50)))?.closedAt).toBe(99);
  });
});

describe("pullChanges", () => {
  const apiWith = (pull: Api["pull"]) => ({ pull }) as unknown as Api;

  it("tarikan pertama dari 0, kursor tersimpan; tarikan berikutnya mundur selama jendela tumpang tindih", async () => {
    const pull = vi.fn(async () => empty({ cursor: 500_000 }));
    expect(await pullChanges(db, apiWith(pull))).toBe("ok");
    expect(pull).toHaveBeenLastCalledWith(0);
    expect((await db.meta.get("pullCursor"))?.value).toBe(500_000);
    await pullChanges(db, apiWith(pull));
    expect(pull).toHaveBeenLastCalledWith(500_000 - PULL_OVERLAP_MS);
  });

  it("beberapa halaman: lanjut dari kursor halaman tanpa tumpang tindih, kursor disimpan setelah halaman terakhir", async () => {
    const pull = vi.fn<Api["pull"]>()
      .mockResolvedValueOnce(empty({ cursor: 111, more: true, transactions: [stx(1)] }))
      .mockResolvedValueOnce(empty({ cursor: 222, more: true, transactions: [stx(2)] }))
      .mockResolvedValueOnce(empty({ cursor: 333, more: false, transactions: [stx(3)] }));
    await pullChanges(db, apiWith(pull));
    expect(pull.mock.calls.map((c) => c[0])).toEqual([0, 111, 222]);
    expect(await db.transactions.count()).toBe(3);
    expect((await db.meta.get("pullCursor"))?.value).toBe(333);
  });

  it("gagal di tengah: kursor tidak maju, data yang sudah diterapkan tetap aman", async () => {
    await db.meta.put({ key: "pullCursor", value: 700_000 });
    const pull = vi.fn<Api["pull"]>().mockResolvedValueOnce(empty({ cursor: 800_000, more: true, transactions: [stx(1)] })).mockRejectedValueOnce(new Error("putus"));
    expect(await pullChanges(db, apiWith(pull))).toBe("error");
    expect((await db.meta.get("pullCursor"))?.value).toBe(700_000);
    expect(await db.transactions.count()).toBe(1);
  });

  it("perangkat pemilik ikut menarik; perangkat belum aktif dilewati", async () => {
    const pull = vi.fn<Api["pull"]>().mockResolvedValue(empty({ cursor: 5, more: false }));
    await db.meta.put({ key: "device", value: { token: "t", id: u(99), kind: "owner", name: "HP" } });
    expect(await pullChanges(db, apiWith(pull))).toBe("ok");
    expect(pull).toHaveBeenCalledTimes(1);
    await db.meta.delete("device");
    expect(await pullChanges(db, apiWith(pull))).toBe("skipped");
    expect(pull).toHaveBeenCalledTimes(1);
  });
});

describe("pruneOld", () => {
  it("memangkas transaksi tersinkron lebih dari 30 hari beserta permintaan void-nya; yang tertunda dan baru dipertahankan", async () => {
    const now = Date.now();
    const day = 86_400_000;
    await db.transactions.bulkAdd([
      { ...stx(1, { createdAt: now - 31 * day }), sync: "synced" },
      { ...stx(2, { createdAt: now - 31 * day }), sync: "pending" },
      { ...stx(3, { createdAt: now - 29 * day }), sync: "synced" },
    ]);
    await db.voidRequests.add({ id: u(80), transactionId: u(1), reason: "x", requestedBy: u(70), requestedByName: "R", requestedAt: 1, status: "pending" });
    expect(await pruneOld(db, now)).toBe(1);
    expect((await db.transactions.toArray()).map((t) => t.id).sort()).toEqual([u(2), u(3)]);
    expect(await db.voidRequests.count()).toBe(0);
  });
});
