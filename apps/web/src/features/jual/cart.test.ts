import { describe, expect, it } from "vitest";
import { addLine, cartCount, changeQty, defaultSelection, optionLabel, resolveSelection, toggleOption, type ModifierGroupView } from "./cart";

const groups: ModifierGroupView[] = [
  { id: "ukuran", name: "Ukuran", selection: "single", required: true, options: [{ id: "reguler", name: "Reguler", priceDelta: 0, isDefault: true }, { id: "besar", name: "Besar", priceDelta: 4000, isDefault: false }] },
  { id: "gula", name: "Gula", selection: "single", required: true, options: [{ id: "normal", name: "Normal", priceDelta: 0, isDefault: true }, { id: "kurang", name: "Kurang", priceDelta: 0, isDefault: false }] },
  { id: "tambahan", name: "Tambahan", selection: "multi", required: false, options: [{ id: "shot", name: "Shot tambahan", priceDelta: 5000, isDefault: false }, { id: "oat", name: "Susu oat", priceDelta: 6000, isDefault: false }] },
];
const base = { productId: "p1", name: "Kopi Susu", detail: "", unit: 22000, cost: 8000, modifiers: [] };

describe("keranjang", () => {
  it("menggabungkan baris dengan produk dan pilihan yang sama", () => {
    const c = addLine(addLine([], base), base);
    expect(c).toHaveLength(1);
    expect(c[0]?.qty).toBe(2);
    expect(cartCount(addLine(c, { ...base, detail: "Besar" }))).toBe(3);
  });
  it("mengurangi sampai nol menghapus baris dan mengembalikannya untuk urungkan", () => {
    const c = addLine([], base);
    const r = changeQty(c, c[0]!.key, -1);
    expect(r.cart).toEqual([]);
    expect(r.removed?.name).toBe("Kopi Susu");
    expect(changeQty(addLine(c, base), c[0]!.key, -1).cart[0]?.qty).toBe(1);
  });
});

describe("lembar modifier", () => {
  it("memilih bawaan: Reguler dan gula normal tanpa tambahan", () => {
    const r = resolveSelection(22000, groups, defaultSelection(groups));
    expect(r).toMatchObject({ unit: 22000, detail: "Reguler · gula normal" });
  });
  it("Besar +4rb dan Shot tambahan +5rb dijumlahkan; detail seperti di desain", () => {
    let sel = defaultSelection(groups);
    sel = toggleOption(groups, sel, "ukuran", "besar");
    sel = toggleOption(groups, sel, "gula", "kurang");
    sel = toggleOption(groups, sel, "tambahan", "shot");
    const r = resolveSelection(22000, groups, sel);
    expect(r.unit).toBe(31000);
    expect(r.detail).toBe("Besar · gula kurang · +Shot tambahan");
    expect(r.modifiers).toContainEqual({ groupName: "Tambahan", optionName: "Shot tambahan", priceDelta: 5000 });
  });
  it("opsi multi bisa dinyalakan dan dimatikan; opsi single menggantikan", () => {
    let sel = defaultSelection(groups);
    sel = toggleOption(groups, sel, "tambahan", "shot");
    sel = toggleOption(groups, sel, "tambahan", "oat");
    expect(sel.tambahan).toEqual(["shot", "oat"]);
    sel = toggleOption(groups, sel, "tambahan", "shot");
    expect(sel.tambahan).toEqual(["oat"]);
    expect(toggleOption(groups, sel, "ukuran", "besar").ukuran).toEqual(["besar"]);
  });
  it("label opsi menampilkan tambahan harga dalam rb", () => {
    expect(optionLabel({ name: "Besar", priceDelta: 4000 })).toBe("Besar +4rb");
    expect(optionLabel({ name: "Reguler", priceDelta: 0 })).toBe("Reguler");
  });
});
