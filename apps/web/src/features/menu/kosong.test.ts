import { describe, expect, it } from "vitest";
import { filterMenu, newForm, validateForm } from "./menu";

describe("daftar menu kosong", () => {
  it("formulir baru tanpa kategori atau menu tidak menghasilkan NaN dan tidak lolos validasi", () => {
    const f = newForm([]);
    expect(f.categoryId).toBe("");
    expect(Number.isNaN(parseInt(f.price, 10) || 0)).toBe(false);
    expect(validateForm(f, [])).toBe("Isi nama menu.");
    expect(validateForm({ ...f, name: "Kopi" }, [])).toBe("Isi harga lebih dari Rp0.");
    expect(filterMenu([], "kopi", "Semua")).toEqual([]);
  });
});
