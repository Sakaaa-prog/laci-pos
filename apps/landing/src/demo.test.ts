import { describe, expect, it } from "vitest";
import { addLine, changeQty, COLS_58, COLS_80, defaultSelection, MODIFIER_GROUPS, PRODUCTS, receiptRows, resolveSelection, toggleOption, twoCol, type CartLine } from "./demo";

const base = (qty: number) => ({ shop: "Kedai Pelita", number: 42, time: "09:14", cashier: "Dimas", lines: [{ name: "Kopi Susu", qty, unit: 22000 }], discountPercent: 0, method: "qris" as const });

describe("struk contoh", () => {
  it("setiap baris tidak melebihi lebar kolom", () => {
    for (const cols of [COLS_58, COLS_80]) {
      for (const row of receiptRows({ ...base(3), cols })) expect(row.text.length).toBeLessThanOrEqual(cols);
    }
  });
  it("memuat TOTAL, metode bayar, dan diskon bila ada", () => {
    const rows = receiptRows({ ...base(2), cols: COLS_58, discountPercent: 10 }).map((r) => r.text);
    expect(rows.some((r) => r.startsWith("TOTAL") && r.endsWith("Rp39.600"))).toBe(true);
    expect(rows.some((r) => r.startsWith("Diskon 10%"))).toBe(true);
    expect(rows.some((r) => r.startsWith("Bayar") && r.endsWith("QRIS"))).toBe(true);
  });
  it("twoCol membungkus bila tidak muat", () => {
    expect(twoCol("a", "b", 10)).toBe("a        b");
    expect(twoCol("panjangsekali", "Rp1.000", 10).includes("\n")).toBe(true);
  });
});

describe("keranjang memakai cart.ts aplikasi", () => {
  it("baris sama digabung dan qty nol menghapus baris", () => {
    const p = PRODUCTS[0]!;
    const line = { productId: p.id, name: p.name, detail: "", unit: p.price, modifiers: [] };
    let cart: CartLine[] = addLine(addLine([], line), line);
    expect(cart).toHaveLength(1);
    expect(cart[0]!.qty).toBe(2);
    cart = changeQty(cart, cart[0]!.key, -2).cart;
    expect(cart).toHaveLength(0);
  });
});

describe("modifier memakai resolveSelection aplikasi", () => {
  it("menghitung harga satuan dan detail", () => {
    let sel = defaultSelection(MODIFIER_GROUPS);
    sel = toggleOption(MODIFIER_GROUPS, sel, "ukuran", "besar");
    sel = toggleOption(MODIFIER_GROUPS, sel, "gula", "kurang");
    sel = toggleOption(MODIFIER_GROUPS, sel, "tambahan", "shot");
    const r = resolveSelection(22000, MODIFIER_GROUPS, sel);
    expect(r.unit).toBe(31000);
    expect(r.detail).toBe("Besar · gula kurang · +Shot tambahan");
  });
  it("detail modifier tampil di struk dan tidak melebihi kolom", () => {
    const rows = receiptRows({ ...base(1), cols: COLS_58, lines: [{ name: "Kopi Susu", detail: "Besar · gula kurang · +Shot tambahan", qty: 1, unit: 31000 }] });
    expect(rows.some((r) => r.text.includes("Besar"))).toBe(true);
    for (const r of rows) expect(r.text.length).toBeLessThanOrEqual(COLS_58);
  });
});
