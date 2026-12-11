import { describe, expect, it } from "vitest";
import { cashDiff, shiftSummary } from "./shift";

describe("shiftSummary", () => {
  it("saldo seharusnya = modal + tunai + kas masuk − kas keluar; void dan non-tunai tidak masuk kas", () => {
    const s = shiftSummary(
      200000,
      [
        { method: "tunai", total: 44000, status: "completed" },
        { method: "tunai", total: 10000, status: "void" },
        { method: "qris", total: 31000, status: "completed" },
        { method: "debit", total: 8000, status: "completed" },
        { method: "transfer", total: 5000, status: "completed" },
      ],
      [{ direction: "in", amount: 50000 }, { direction: "out", amount: 20000 }],
    );
    expect(s).toMatchObject({ tunai: 44000, cashIn: 50000, cashOut: -20000, expected: 274000, nonTunaiTotal: 44000, sales: 88000 });
    expect(s.nonTunai.qris).toEqual({ amount: 31000, count: 1 });
  });
});

describe("cashDiff", () => {
  it("memakai teks desain", () => {
    expect(cashDiff(100, 100)).toMatchObject({ kind: "ok", text: "Sesuai. Tidak ada selisih kas." });
    expect(cashDiff(85000, 100000).text).toBe("Selisih kurang Rp15.000 dari saldo seharusnya");
    expect(cashDiff(105000, 100000)).toMatchObject({ kind: "over", text: "Selisih lebih Rp5.000 dari saldo seharusnya" });
  });
});
