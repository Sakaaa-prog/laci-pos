import { describe, expect, it } from "vitest";
import type { TxRow } from "../../db/schema";
import { shortRupiah, summarize } from "./summary";

const TZ = "Asia/Makassar"; // UTC+8
const NOW = new Date("2026-12-11T06:30:00Z"); // 14:30 WITA
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 11, hh - 8, mm)).getTime();
const item = (name: string, unitPrice: number, cost: number, qty: number) => ({ id: crypto.randomUUID(), productId: null, name, detail: "", unitPrice, cost, qty, lineTotal: unitPrice * qty, modifiers: [] });
const tx = (n: number, over: Partial<TxRow>): TxRow => ({ id: `t${n}`, shiftId: "s", registerId: "r", receiptNo: n, cashierId: "c", cashierName: "C", createdAt: at(9), discountPercent: 0, subtotal: 0, discount: 0, total: 0, status: "completed", method: "tunai", reference: null, tendered: null, items: [], sync: "synced", ...over });

// Hitungan tangan:
// t1 09:10 tunai   2 Kopi Susu (22.000, modal 8.000) = 44.000      laba 44.000-16.000 = 28.000
// t2 09:40 qris    1 Kopi Susu + 1 Es Teh (8.000, modal 2.000) = 30.000   laba 30.000-10.000 = 20.000
// t3 14:05 debit   3 Es Teh = 24.000                               laba 24.000-6.000 = 18.000
// t4 10:00 tunai   void (tidak dihitung)
// t5 kemarin (tidak dihitung)
// t6 12:00 tunai   diskon 10%: 1 Croissant 20.000 modal 9.000 → total 18.000, laba 18.000-9.000 = 9.000
const rows = [
  tx(1, { createdAt: at(9, 10), total: 44_000, items: [item("Kopi Susu", 22_000, 8_000, 2)] }),
  tx(2, { createdAt: at(9, 40), total: 30_000, method: "qris", items: [item("Kopi Susu", 22_000, 8_000, 1), item("Es Teh Manis", 8_000, 2_000, 1)] }),
  tx(3, { createdAt: at(14, 5), total: 24_000, method: "debit", items: [item("Es Teh Manis", 8_000, 2_000, 3)] }),
  tx(4, { createdAt: at(10), total: 99_000, status: "void", items: [item("Nasi Goreng", 28_000, 11_000, 3)] }),
  tx(5, { createdAt: at(9) - 24 * 3600_000, total: 77_000, items: [item("Latte", 26_000, 9_500, 1)] }),
  tx(6, { createdAt: at(12), total: 18_000, discountPercent: 10, discount: 2_000, subtotal: 20_000, items: [item("Croissant", 20_000, 9_000, 1)] }),
];

describe("ringkasan pemilik", () => {
  const s = summarize(rows, TZ, NOW);
  it("omzet, jumlah, rata-rata, laba kotor cocok hitungan tangan; void dan kemarin tidak dihitung", () => {
    expect(s.omzet).toBe(44_000 + 30_000 + 24_000 + 18_000); // 116.000
    expect(s.count).toBe(4);
    expect(s.average).toBe(29_000);
    expect(s.profit).toBe(28_000 + 20_000 + 18_000 + 9_000); // 75.000
  });
  it("omzet per jam: 07–14, jam berjalan ditandai", () => {
    expect(s.hours.map((h) => h.hour)).toEqual([7, 8, 9, 10, 11, 12, 13, 14]);
    expect(s.hours.find((h) => h.hour === 9)?.total).toBe(74_000);
    expect(s.hours.find((h) => h.hour === 10)?.total).toBe(0);
    expect(s.hours.find((h) => h.hour === 14)).toMatchObject({ total: 24_000, current: true });
  });
  it("produk terlaris dan metode pembayaran", () => {
    expect(s.top).toEqual([
      { name: "Es Teh Manis", qty: 4, pct: 100 },
      { name: "Kopi Susu", qty: 3, pct: 75 },
      { name: "Croissant", qty: 1, pct: 25 },
    ]);
    expect(s.methods).toEqual([
      { method: "tunai", amount: 62_000, pct: 53 },
      { method: "qris", amount: 30_000, pct: 26 },
      { method: "debit", amount: 24_000, pct: 21 },
      { method: "transfer", amount: 0, pct: 0 },
    ]);
  });
  it("hari kosong: nol semua tanpa pembagian dengan nol; penjualan di luar 07–14 memperluas grafik", () => {
    const e = summarize([], TZ, NOW);
    expect(e).toMatchObject({ omzet: 0, count: 0, average: 0, profit: 0, top: [] });
    expect(summarize([tx(9, { createdAt: at(6, 30), total: 5_000, items: [item("Air", 5_000, 2_500, 1)] })], TZ, NOW).hours[0]?.hour).toBe(6);
  });
  it("laba memakai harga modal yang tersimpan di baris, bukan harga modal terbaru", () => {
    expect(summarize([tx(1, { total: 10_000, items: [item("X", 10_000, 4_000, 1)] })], TZ, NOW).profit).toBe(6_000);
  });
  it("format singkat", () => {
    expect(shortRupiah(74_000)).toBe("74 rb");
    expect(shortRupiah(1_500_000)).toBe("1,5 jt");
  });
});
