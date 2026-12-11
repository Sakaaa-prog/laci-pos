import { describe, expect, it } from "vitest";
import { cartTotals, parseDiscountPercent } from "./cart";

describe("parseDiscountPercent", () => {
  it("hanya angka, dibatasi 0 sampai 100", () => {
    expect(parseDiscountPercent("")).toBe(0);
    expect(parseDiscountPercent("abc")).toBe(0);
    expect(parseDiscountPercent("15")).toBe(15);
    expect(parseDiscountPercent("1a5%")).toBe(15);
    expect(parseDiscountPercent("-5")).toBe(5);
    expect(parseDiscountPercent("100")).toBe(100);
    expect(parseDiscountPercent("250")).toBe(100);
    expect(parseDiscountPercent("007")).toBe(7);
  });
});

describe("cartTotals dengan diskon persen", () => {
  const lines = [{ unitPrice: 22000, qty: 1 }, { unitPrice: 8000, qty: 1 }];
  it("membulatkan diskon ke rupiah terdekat", () => {
    expect(cartTotals(lines, 0)).toEqual({ subtotal: 30000, discount: 0, total: 30000 });
    expect(cartTotals(lines, 15)).toEqual({ subtotal: 30000, discount: 4500, total: 25500 });
    expect(cartTotals([{ unitPrice: 15001, qty: 1 }], 7)).toEqual({ subtotal: 15001, discount: 1050, total: 13951 });
    expect(cartTotals(lines, 100)).toEqual({ subtotal: 30000, discount: 30000, total: 0 });
  });
});
