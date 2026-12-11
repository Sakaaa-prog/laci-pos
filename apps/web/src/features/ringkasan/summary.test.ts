import { describe, expect, it } from "vitest";
import type { TxRow } from "../../db/schema";
import { shortRupiah, summarize } from "./summary";

const TZ = "Asia/Makassar"; // UTC+8
const NOW = new Date("2026-12-11T06:30:00Z"); // 14:30 WITA
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 11, hh - 8, mm)).getTime();
const item = (name: string, unitPrice: number, qty: number) => ({ id: crypto.randomUUID(), productId: null, name, detail: "", unitPrice, qty, lineTotal: unitPrice * qty, modifiers: [] });
const tx = (n: number, over: Partial<TxRow>): TxRow => ({ id: `t${n}`, shiftId: "s", registerId: "r", receiptNo: n, cashierId: "c", cashierName: "C", createdAt: at(9), discountPercent: 0, subtotal: 0, discount: 0, total: 0, status: "completed", method: "tunai", reference: null, tendered: null, items: [], sync: "synced", ...over });

// Hitungan tangan:
// t1 09:10 tunai   2 Kopi Susu (22.000) = 44.000
// t2 09:40 qris    1 Kopi Susu + 1 Es Teh (8.000) = 30.000
// t3 14:05 debit   3 Es Teh = 24.000
// t4 10:00 tunai   void (tidak dihitung)
// t5 kemarin (tidak dihitung)
// t6 12:00 tunai   diskon 10%: 1 Croissant 20.000 → total 18.000
const rows = [
  tx(1, { createdAt: at(9, 10), total: 44_000, items: [item("Kopi Susu", 22_000, 2)] }),
  tx(2, { createdAt: at(9, 40), total: 30_000, method: "qris", items: [item("Kopi Susu", 22_000, 1), item("Es Teh Manis", 8_000, 1)] }),
  tx(3, { createdAt: at(14, 5), total: 24_000, method: "debit", items: [item("Es Teh Manis", 8_000, 3)] }),
  tx(4, { createdAt: at(10), total: 99_000, status: "void", items: [item("Nasi Goreng", 28_000, 3)] }),
  tx(5, { createdAt: at(9) - 24 * 3600_000, total: 77_000, items: [item("Latte", 26_000, 1)] }),
  tx(6, { createdAt: at(12), total: 18_000, discountPercent: 10, discount: 2_000, subtotal: 20_000, items: [item("Croissant", 20_000, 1)] }),
];

describe("ringkasan pemilik", () => {
  const s = summarize(rows, TZ, NOW);
  it("omzet, jumlah, rata-rata, cocok hitungan tangan; void dan kemarin tidak dihitung", () => {
    expect(s.omzet).toBe(44_000 + 30_000 + 24_000 + 18_000); // 116.000
    expect(s.count).toBe(4);
    expect(s.average).toBe(29_000);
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
    expect(e).toMatchObject({ omzet: 0, count: 0, average: 0, top: [] });
    expect(summarize([tx(9, { createdAt: at(6, 30), total: 5_000, items: [item("Air", 5_000, 1)] })], TZ, NOW).hours[0]?.hour).toBe(6);
  });
  it("format singkat", () => {
    expect(shortRupiah(74_000)).toBe("74 rb");
    expect(shortRupiah(1_500_000)).toBe("1,5 jt");
  });
});

describe("ringkasan di batas hari WITA", () => {
  const wita = (h: number, m: number, day = 11) => Date.UTC(2026, 11, day, h - 8, m); // jam dinding WITA
  const mk = (n: number, createdAt: number, total: number) => tx(n, { createdAt, total, items: [item("Kopi", total, 1)] });
  it("transaksi 23:30 WITA dihitung hari itu; 00:30 WITA masuk hari berikutnya, tidak tercampur dengan UTC", () => {
    const rows2 = [mk(1, wita(23, 30), 10_000), mk(2, wita(0, 30, 12), 7_000), mk(3, wita(0, 30), 3_000)];
    const malam = summarize(rows2, TZ, new Date(wita(23, 45)));
    expect(malam.omzet).toBe(10_000 + 3_000); // 00:30 tanggal 11 dan 23:30 tanggal 11
    expect(malam.count).toBe(2);
    const besok = summarize(rows2, TZ, new Date(wita(0, 45, 12)));
    expect(besok.omzet).toBe(7_000);
    expect(besok.count).toBe(1);
  });
  it("omzet per jam: 23:30 di kolom 23, 00:30 di kolom 0 (bukan jam UTC 15 dan 16)", () => {
    const s2 = summarize([mk(1, wita(23, 30), 10_000), mk(2, wita(0, 30), 3_000)], TZ, new Date(wita(23, 45)));
    expect(s2.hours.find((h) => h.hour === 23)?.total).toBe(10_000);
    expect(s2.hours.find((h) => h.hour === 0)?.total).toBe(3_000);
    expect(s2.hours.some((h) => h.hour === 15 || h.hour === 16)).toBe(true); // rentang kolom 0..23 memuat semuanya
    expect(s2.hours.find((h) => h.hour === 15)?.total).toBe(0);
    expect(s2.hours.find((h) => h.hour === 16)?.total).toBe(0);
  });
  it("jumlah omzet per jam sama dengan omzet; metode pembayaran sama dengan omzet (properti acak, void tidak dihitung)", () => {
    let a = 12345;
    const rnd = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let run = 0; run < 20; run++) {
      const list = Array.from({ length: 40 }, (_, i) => tx(i, { createdAt: wita(0, 0) + Math.floor(rnd() * 24 * 3600_000), total: (1 + Math.floor(rnd() * 100)) * 500, status: rnd() < 0.2 ? "void" : "completed", method: (["tunai", "qris", "debit", "transfer"] as const)[Math.floor(rnd() * 4)]! }));
      const s3 = summarize(list, TZ, new Date(wita(23, 59)));
      const live = list.filter((t) => t.status !== "void");
      expect(s3.omzet).toBe(live.reduce((x, t) => x + t.total, 0));
      expect(s3.count).toBe(live.length);
      expect(s3.hours.reduce((x, h) => x + h.total, 0)).toBe(s3.omzet);
      expect(s3.methods.reduce((x, m) => x + m.amount, 0)).toBe(s3.omzet);
    }
  });
});
