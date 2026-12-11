import { describe, expect, it } from "vitest";
import { auditText } from "./audit";
import { menuChanges, type MenuState } from "./menu";

const base: MenuState = { name: "Kopi Susu", price: 22000, category: "Kopi", active: true, hasModifiers: true, photo: null };

describe("teks audit menu (persis desain)", () => {
  it("menu baru", () => {
    expect(auditText("menu_create", { name: "Kopi Gula Aren", price: 24000, category: "Kopi" })).toBe("Menu ditambah: Kopi Gula Aren, Rp24.000, kategori Kopi");
  });
  it("perubahan digabung dengan koma, urutan nama, harga, kategori, status, foto, pilihan", () => {
    const after: MenuState = { name: "Kopi Susu Gula Aren", price: 24000, category: "Non-kopi", active: false, hasModifiers: false, photo: "x" };
    const changes = menuChanges(base, after).join(", ");
    expect(changes).toBe("nama Kopi Susu menjadi Kopi Susu Gula Aren, harga Rp22.000 menjadi Rp24.000, kategori Kopi menjadi Non-kopi, dinonaktifkan, foto diubah, pilihan tambahan dimatikan");
    expect(auditText("menu_update", { name: "Kopi Susu", changes })).toBe(`Menu Kopi Susu diubah: ${changes}`);
  });
  it("ditampilkan kembali, pilihan diaktifkan, tanpa perubahan", () => {
    expect(menuChanges({ ...base, active: false, hasModifiers: false }, base)).toEqual(["ditampilkan kembali", "pilihan tambahan diaktifkan"]);
    expect(menuChanges(base, base)).toEqual([]);
    expect(auditText("menu_update", { name: "Kopi Susu", changes: "" })).toBe("Menu Kopi Susu diubah: tanpa perubahan");
  });
});
