import { describe, expect, it } from "vitest";
import { monthBars, monthTotalLabel } from "./monthly";

describe("grafik omzet bulanan", () => {
  const months = [10_200_000, 20_400_000, 18_600_000, 22_100_000, 25_300_000, 24_000_000, 27_800_000, 29_500_000, 31_200_000, 34_000_000, 36_400_000, 6_464_000];
  const bars = monthBars({ year: 2026, currentMonth: 12, months });
  it("12 batang, label juta rupiah satu desimal berkoma, tinggi sebanding (maksimum 110 px)", () => {
    expect(bars).toHaveLength(12);
    expect(bars.map((b) => b.label)).toEqual(["10,2", "20,4", "18,6", "22,1", "25,3", "24,0", "27,8", "29,5", "31,2", "34,0", "36,4", "6,5"]);
    expect(bars[10]!.px).toBe(110);
    expect(bars[0]!.px).toBe(Math.round((10_200_000 / 36_400_000) * 110));
    expect(bars.map((b) => b.name).slice(0, 5)).toEqual(["Jan", "Feb", "Mar", "Apr", "Mei"]);
  });
  it("hanya bulan berjalan berwarna hijau tua", () => {
    expect(bars.filter((b) => b.bg === "#0B6E4F").map((b) => b.name)).toEqual(["Des"]);
  });
  it("bulan kosong tetap setinggi 4 px; total bulan berjalan dalam rupiah", () => {
    const z = monthBars({ year: 2026, currentMonth: 1, months: Array(12).fill(0) });
    expect(z.every((b) => b.px === 4 && b.label === "0,0")).toBe(true);
    expect(monthTotalLabel({ year: 2026, currentMonth: 12, months })).toBe("Rp6.464.000");
  });
});
