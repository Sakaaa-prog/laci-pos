import { describe, expect, it } from "vitest";
import type { OwnerReport } from "@laci/shared";
import { alerts, bestLine, cashLine, pendingCount, totals, VOID_TEXT, voidHead, voidMeta, voidStatus } from "./ownerView";

const p = (omzet: number, trx: number, cash = { count: 0, short: 0, over: 0 }, best: { name: string; qty: number } | null = null) => ({ omzet, trx, best, cash });
const report: OwnerReport = {
  outlets: [
    { id: "a", name: "Panakkukang", today: p(530000, 10, undefined, { name: "Kopi Susu", qty: 5 }), week: p(3640000, 71) },
    { id: "b", name: "Antang", today: p(288000, 6, { count: 1, short: 15000, over: 0 }), week: p(1980000, 44, { count: 3, short: 30000, over: 0 }) },
  ],
  shortfalls: [{ outlet: "Antang", cashier: "Rina Lestari", amount: 15000 }],
  voids: [
    { id: "00000000-0000-4000-8000-000000000001", receipt: "#2041", outlet: "Tamalanrea", timeZone: "Asia/Makassar", requestedAt: Date.UTC(2026, 11, 11, 4, 12), cashier: "Bima Saputra", method: "tunai", total: 15000, items: "1× Teh Tarik", reason: "Salah input", status: "pending", decidedAt: null },
    { id: "00000000-0000-4000-8000-000000000002", receipt: "#1187", outlet: "Panakkukang", timeZone: "Asia/Makassar", requestedAt: Date.UTC(2026, 11, 11, 4, 31), cashier: "Dimas Pratama", method: "qris", total: 96000, items: "2× Nasi Goreng", reason: "Batal", status: "approved", decidedAt: Date.UTC(2026, 11, 11, 4, 40) },
    { id: "00000000-0000-4000-8000-000000000003", receipt: "#1190", outlet: "Antang", timeZone: "Asia/Makassar", requestedAt: Date.UTC(2026, 11, 11, 5, 0), cashier: "Rina Lestari", method: "debit", total: 20000, items: "1× Latte", reason: "Salah", status: "rejected", decidedAt: Date.UTC(2026, 11, 11, 5, 5) },
  ],
};

describe("tampilan Owner", () => {
  it("total lintas gerai", () => {
    expect(totals(report, "today")).toEqual({ omzet: 818000, trx: 16, outlets: 2 });
    expect(totals(report, "week")).toEqual({ omzet: 5620000, trx: 115, outlets: 2 });
  });
  it("teks selisih laci sesuai desain", () => {
    expect(cashLine(report.outlets[0]!.today, "today")).toBe("Laci pas, tidak ada selisih");
    expect(cashLine(report.outlets[1]!.today, "today")).toBe("Selisih laci kurang Rp15.000");
    expect(cashLine(report.outlets[0]!.week, "week")).toBe("Tidak ada selisih laci");
    expect(cashLine(report.outlets[1]!.week, "week")).toBe("3 selisih laci dalam 7 hari");
  });
  it("terlaris dan peringatan memakai teks desain", () => {
    expect(bestLine(report.outlets[0]!.today)).toBe("Kopi Susu (5)");
    expect(bestLine(report.outlets[1]!.today)).toBe("—");
    expect(alerts(report)).toEqual([
      { tone: "danger", text: "Antang: selisih kas kurang Rp15.000 pada shift Rina Lestari. Tinjau laporan shift untuk rinciannya." },
    ]);
  });
  it("kartu void: kepala, meta, status, lencana, dan teks lembar PIN", () => {
    const [pending, approved, rejected] = report.voids;
    expect(pendingCount(report)).toBe(1);
    expect(voidHead(pending!)).toBe("#2041 · Tamalanrea");
    expect(voidMeta(pending!)).toBe("12:12 · Kasir Bima Saputra · Tunai");
    expect(voidMeta(approved!)).toBe("12:31 · Kasir Dimas Pratama · QRIS");
    expect(voidStatus(pending!)).toBeNull();
    expect(voidStatus(approved!)).toBe("Void disetujui · 12:40");
    expect(voidStatus(rejected!)).toBe("Ditolak · 13:05 · transaksi tetap aktif");
    expect(VOID_TEXT.sheetInfo("approve", pending!)).toBe("Setujui void #2041 (Rp15.000) di Tamalanrea.");
    expect(VOID_TEXT.sheetInfo("reject", approved!)).toBe("Tolak void #1187 (Rp96.000) di Panakkukang.");
    expect(VOID_TEXT.badPin(4)).toBe("PIN salah. Sisa percobaan 4.");
    expect(VOID_TEXT.rejected("#2041")).toBe("Permintaan void #2041 ditolak. Transaksi tetap aktif.");
  });
});
