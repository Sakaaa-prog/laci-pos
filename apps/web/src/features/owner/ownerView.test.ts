import { describe, expect, it } from "vitest";
import type { OwnerReport } from "@laci/shared";
import { alerts, bestLine, cashLine, totals } from "./ownerView";

const p = (omzet: number, trx: number, cash = { count: 0, short: 0, over: 0 }, best: { name: string; qty: number } | null = null) => ({ omzet, trx, best, cash });
const report: OwnerReport = {
  outlets: [
    { id: "a", name: "Panakkukang", today: p(530000, 10, undefined, { name: "Kopi Susu", qty: 5 }), week: p(3640000, 71) },
    { id: "b", name: "Antang", today: p(288000, 6, { count: 1, short: 15000, over: 0 }), week: p(1980000, 44, { count: 3, short: 30000, over: 0 }) },
  ],
  shortfalls: [{ outlet: "Antang", cashier: "Rina Lestari", amount: 15000 }],
  pendingVoids: [{ outlet: "Tamalanrea", count: 2 }],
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
      { tone: "warn", text: "Tamalanrea: 2 permintaan void hari ini menunggu tinjauan di log audit." },
    ]);
  });
});
