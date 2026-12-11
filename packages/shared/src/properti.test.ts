import { describe, expect, it } from "vitest";
import { businessDate, cartTotals, cashDiff, cashSuggestions, formatClock, formatRupiah, minuteOfDay, parseDiscountPercent, shiftSummary, type PayMethod } from "./index";

/** Pembangkit acak deterministik (mulberry32) agar kegagalan bisa diulang. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const RUNS = 2000;

describe("properti: total, diskon persen, pembulatan", () => {
  it("diskon bilangan bulat rupiah, 0 ≤ diskon ≤ subtotal, total = subtotal − diskon ≥ 0", () => {
    const r = rng(1);
    for (let i = 0; i < RUNS; i++) {
      const lines = Array.from({ length: int(r, 0, 12) }, () => ({ unitPrice: int(r, 0, 500) * 500, qty: int(r, 1, 20) }));
      const pct = int(r, 0, 100);
      const t = cartTotals(lines, pct);
      expect(t.subtotal).toBe(lines.reduce((a, l) => a + l.unitPrice * l.qty, 0));
      expect(Number.isInteger(t.discount) && Number.isInteger(t.total)).toBe(true);
      expect(t.discount).toBeGreaterThanOrEqual(0);
      expect(t.discount).toBeLessThanOrEqual(t.subtotal);
      expect(t.total).toBe(t.subtotal - t.discount);
      expect(Math.abs(t.discount - (t.subtotal * pct) / 100)).toBeLessThanOrEqual(0.5);
    }
  });

  it("diskon 0% tidak mengubah total, 100% membuat total nol, dan diskon naik seiring persen", () => {
    const r = rng(2);
    for (let i = 0; i < RUNS; i++) {
      const lines = [{ unitPrice: int(r, 1, 400) * 500, qty: int(r, 1, 9) }];
      expect(cartTotals(lines, 0).total).toBe(cartTotals(lines, 0).subtotal);
      expect(cartTotals(lines, 100).total).toBe(0);
      const p = int(r, 0, 99);
      expect(cartTotals(lines, p + 1).discount).toBeGreaterThanOrEqual(cartTotals(lines, p).discount);
    }
  });

  it("urutan baris tidak memengaruhi hasil", () => {
    const r = rng(3);
    for (let i = 0; i < 500; i++) {
      const lines = Array.from({ length: int(r, 2, 8) }, () => ({ unitPrice: int(r, 1, 100) * 1000, qty: int(r, 1, 5) }));
      const pct = int(r, 0, 100);
      expect(cartTotals([...lines].reverse(), pct)).toEqual(cartTotals(lines, pct));
    }
  });

  it("parseDiscountPercent selalu 0..100 bulat", () => {
    const r = rng(4);
    for (let i = 0; i < RUNS; i++) {
      const s = Array.from({ length: int(r, 0, 6) }, () => String.fromCharCode(int(r, 32, 126))).join("");
      const v = parseDiscountPercent(s);
      expect(Number.isInteger(v) && v >= 0 && v <= 100).toBe(true);
    }
  });
});

describe("properti: kembalian dan saran uang", () => {
  it("saran uang: ≤ 4 nilai, tanpa duplikat, selalu ≥ total, dimulai uang pas", () => {
    const r = rng(5);
    for (let i = 0; i < RUNS; i++) {
      const total = int(r, 0, 2_000_000);
      const s = cashSuggestions(total);
      expect(s[0]).toBe(total);
      expect(s.length).toBeLessThanOrEqual(4);
      expect(new Set(s).size).toBe(s.length);
      for (const v of s) expect(v).toBeGreaterThanOrEqual(total);
    }
  });

  it("kembalian dari tiap saran tidak negatif dan kurang dari satu langkah pembulatan", () => {
    const r = rng(6);
    for (let i = 0; i < RUNS; i++) {
      const total = int(r, 1, 2_000_000);
      for (const tendered of cashSuggestions(total)) {
        const change = tendered - total;
        expect(change).toBeGreaterThanOrEqual(0);
        expect(change).toBeLessThan(100_000);
        const d = cashDiff(tendered, tendered);
        expect(d.kind).toBe("ok");
      }
    }
  });

  it("format rupiah: bulat, ribuan bertitik, dan bisa dibaca kembali", () => {
    const r = rng(7);
    for (let i = 0; i < RUNS; i++) {
      const n = int(r, -50_000_000, 50_000_000);
      const s = formatRupiah(n);
      expect(s.replace(/[^0-9]/g, "")).toBe(String(Math.abs(n)));
      expect(s.startsWith(n < 0 ? "-Rp" : "Rp")).toBe(true);
      expect(/^-?Rp(0|[1-9]\d{0,2}(\.\d{3})*)$/.test(s)).toBe(true);
    }
  });
});

describe("properti: ringkasan shift dan jumlah laporan", () => {
  const METHODS: PayMethod[] = ["tunai", "qris", "debit", "transfer"];
  it("penjualan = jumlah transaksi non-void; saldo seharusnya = modal + tunai + masuk − keluar; void tidak berpengaruh", () => {
    const r = rng(8);
    for (let i = 0; i < RUNS; i++) {
      const txs = Array.from({ length: int(r, 0, 30) }, () => ({ method: METHODS[int(r, 0, 3)]!, total: int(r, 1, 400) * 500, status: (r() < 0.2 ? "void" : "completed") as "void" | "completed" }));
      const moves = Array.from({ length: int(r, 0, 5) }, () => ({ direction: (r() < 0.5 ? "in" : "out") as "in" | "out", amount: int(r, 1, 100) * 1000 }));
      const modal = int(r, 0, 100) * 10_000;
      const s = shiftSummary(modal, txs, moves);
      const live = txs.filter((t) => t.status !== "void");
      expect(s.sales).toBe(live.reduce((a, t) => a + t.total, 0));
      expect(s.sales).toBe(s.tunai + s.nonTunaiTotal);
      expect(s.nonTunai.qris.count + s.nonTunai.debit.count + s.nonTunai.transfer.count + live.filter((t) => t.method === "tunai").length).toBe(live.length);
      const inn = moves.filter((m) => m.direction === "in").reduce((a, m) => a + m.amount, 0);
      const out = moves.filter((m) => m.direction === "out").reduce((a, m) => a + m.amount, 0);
      expect(s.expected).toBe(modal + s.tunai + inn - out);
      expect(shiftSummary(modal, live, moves)).toEqual(s);
    }
  });
});

const TZ = "Asia/Makassar"; // WITA = UTC+8, tanpa waktu musim panas
const utc = (y: number, m: number, d: number, hh: number, mm: number) => new Date(Date.UTC(y, m - 1, d, hh, mm));

describe("zona waktu gerai (WITA): batas hari dan bulan", () => {
  it("23:30 WITA masih hari itu, 00:30 WITA sudah hari berikutnya (UTC berbeda hari dari WITA)", () => {
    expect(businessDate(utc(2026, 3, 14, 15, 30), TZ)).toBe("2026-03-14"); // 23:30 WITA
    expect(businessDate(utc(2026, 3, 14, 16, 30), TZ)).toBe("2026-03-15"); // 00:30 WITA
    expect(businessDate(utc(2026, 3, 14, 15, 59), TZ)).toBe("2026-03-14");
    expect(businessDate(utc(2026, 3, 14, 16, 0), TZ)).toBe("2026-03-15");
    expect(businessDate(utc(2026, 3, 14, 23, 59), TZ)).toBe("2026-03-15"); // di UTC masih tanggal 14
  });

  it("batas bulan dan tahun, termasuk Februari kabisat dan bukan kabisat", () => {
    expect(businessDate(utc(2026, 1, 31, 15, 30), TZ)).toBe("2026-01-31");
    expect(businessDate(utc(2026, 1, 31, 16, 30), TZ)).toBe("2026-02-01");
    expect(businessDate(utc(2026, 2, 28, 16, 30), TZ)).toBe("2026-03-01");
    expect(businessDate(utc(2028, 2, 28, 16, 30), TZ)).toBe("2028-02-29");
    expect(businessDate(utc(2026, 12, 31, 15, 30), TZ)).toBe("2026-12-31");
    expect(businessDate(utc(2026, 12, 31, 16, 30), TZ)).toBe("2027-01-01");
  });

  it("jam dan menit di zona gerai, bukan UTC", () => {
    expect(formatClock(utc(2026, 3, 14, 15, 30), TZ)).toBe("23:30");
    expect(formatClock(utc(2026, 3, 14, 16, 30), TZ)).toBe("00:30");
    expect(minuteOfDay(utc(2026, 3, 14, 16, 30), TZ)).toBe(30);
    expect(minuteOfDay(utc(2026, 3, 14, 15, 59), TZ)).toBe(23 * 60 + 59);
  });

  it("properti: tanggal bisnis WITA = tanggal UTC setelah digeser 8 jam, untuk sembarang waktu", () => {
    const r = rng(9);
    for (let i = 0; i < RUNS; i++) {
      const ms = Date.UTC(2020, 0, 1) + Math.floor(r() * 12 * 365 * 24 * 3600_000);
      expect(businessDate(new Date(ms), TZ)).toBe(new Date(ms + 8 * 3600_000).toISOString().slice(0, 10));
    }
  });
});
