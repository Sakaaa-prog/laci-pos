import { describe, expect, it } from "vitest";
import { formatRupiah, shortRupiah } from "./money";

describe("formatRupiah", () => {
  it("memformat tanpa desimal dengan pemisah titik", () => {
    expect(formatRupiah(0)).toBe("Rp0");
    expect(formatRupiah(22000)).toBe("Rp22.000");
    expect(formatRupiah(1234567)).toBe("Rp1.234.567");
  });
  it("menaruh tanda minus sebelum Rp", () => {
    expect(formatRupiah(-15000)).toBe("-Rp15.000");
  });
});

describe("shortRupiah", () => {
  it("meringkas ribuan dan jutaan", () => {
    expect(shortRupiah(22000)).toBe("22 rb");
    expect(shortRupiah(1500000)).toBe("1,5 jt");
  });
});
