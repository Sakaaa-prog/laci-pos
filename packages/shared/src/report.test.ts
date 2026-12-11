import { describe, expect, it } from "vitest";
import { formatJuta, monthlyReportSchema } from "./report";

describe("formatJuta", () => {
  it("juta rupiah satu desimal dengan koma", () => {
    expect(formatJuta(0)).toBe("0,0");
    expect(formatJuta(10_200_000)).toBe("10,2");
    expect(formatJuta(34_000_000)).toBe("34,0");
    expect(formatJuta(6_449_999)).toBe("6,4");
    expect(formatJuta(6_450_000)).toBe("6,5");
    expect(formatJuta(1_234_567_000)).toBe("1234,6");
    expect(formatJuta(40_000)).toBe("0,0");
    expect(formatJuta(50_000)).toBe("0,1");
  });
  it("skema menuntut 12 bulan", () => {
    expect(monthlyReportSchema.safeParse({ year: 2026, currentMonth: 12, months: Array(12).fill(0) }).success).toBe(true);
    expect(monthlyReportSchema.safeParse({ year: 2026, currentMonth: 12, months: [1, 2] }).success).toBe(false);
  });
});
