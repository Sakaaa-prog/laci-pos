import { describe, expect, it } from "vitest";
import type { TxRow } from "../../db/schema";
import { itemSummary, visibleTransactions } from "./filter";

const TZ = "Asia/Makassar";
const NOW = new Date("2026-12-11T06:30:00Z"); // 14:30 WITA
const base = { shiftId: "s", registerId: "r", discountPercent: 0, subtotal: 0, discount: 0, tendered: null, reference: null, sync: "synced", items: [], cashierName: "X" } as const;
const mk = (n: number, over: Partial<TxRow>): TxRow => ({ ...base, id: `t${n}`, receiptNo: n, cashierId: "dimas", createdAt: NOW.getTime() - n * 60_000, total: 1000 * n, status: "completed", method: "tunai", ...over }) as TxRow;

const all = [
  mk(1, { method: "tunai" }),
  mk(2, { method: "qris" }),
  mk(3, { method: "debit", cashierId: "rina" }),
  mk(4, { method: "tunai", status: "void" }),
  mk(5, { method: "tunai", createdAt: NOW.getTime() - 26 * 3600_000 }), // kemarin
];
const ids = (r: TxRow[]) => r.map((t) => t.id);

describe("riwayat", () => {
  it("hanya hari ini; kasir hanya miliknya; pemilik semua; terbaru di atas", () => {
    expect(ids(visibleTransactions(all, { id: "dimas", role: "cashier" }, "semua", TZ, NOW))).toEqual(["t1", "t2", "t4"]);
    expect(ids(visibleTransactions(all, { id: "h", role: "owner" }, "semua", TZ, NOW))).toEqual(["t1", "t2", "t3", "t4"]);
  });
  it("filter menghasilkan himpunan yang benar; void tidak masuk Tunai/Non-tunai", () => {
    const owner = { id: "h", role: "owner" };
    expect(ids(visibleTransactions(all, owner, "tunai", TZ, NOW))).toEqual(["t1"]);
    expect(ids(visibleTransactions(all, owner, "nontunai", TZ, NOW))).toEqual(["t2", "t3"]);
    expect(ids(visibleTransactions(all, owner, "void", TZ, NOW))).toEqual(["t4"]);
  });
  it("ringkasan item", () => {
    expect(itemSummary({ items: [{ qty: 2, name: "Es Teh" }, { qty: 1, name: "Kopi" }] } as TxRow)).toBe("2× Es Teh, 1× Kopi");
  });
});

describe("filter Void dengan permintaan menunggu", () => {
  it("transaksi yang menunggu persetujuan ikut filter Void tetapi tetap di Tunai", () => {
    const owner = { id: "h", role: "owner" };
    const pending = new Set(["t1"]);
    expect(ids(visibleTransactions(all, owner, "void", TZ, NOW, pending))).toEqual(["t1", "t4"]);
    expect(ids(visibleTransactions(all, owner, "tunai", TZ, NOW, pending))).toEqual(["t1"]);
  });
});
