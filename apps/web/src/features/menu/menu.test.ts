import { describe, expect, it } from "vitest";
import type { MenuItem } from "@laci/shared";
import { navFor } from "../../app/Shell";
import { checkPhoto, errorText, filterMenu, formFromItem, newForm, validateForm } from "./menu";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const item = (n: number, name: string, category: string, over: Partial<MenuItem> = {}): MenuItem => ({ id: id(n), name, categoryId: id(9), category, price: 10_000, active: true, hasModifiers: false, photoUrl: null, deletable: false, ...over });
const items = [item(1, "Kopi Susu", "Kopi"), item(2, "Americano", "Kopi", { active: false }), item(3, "Teh Tarik", "Non-kopi"), item(4, "Croissant", "Makanan")];

describe("daftar kelola menu", () => {
  it("cari tanpa membedakan huruf, filter kategori, dan menampilkan yang nonaktif", () => {
    expect(filterMenu(items, "", "Semua")).toHaveLength(4);
    expect(filterMenu(items, "  KOPI ", "Semua").map((i) => i.name)).toEqual(["Kopi Susu"]);
    expect(filterMenu(items, "", "Kopi").map((i) => i.name)).toEqual(["Kopi Susu", "Americano"]);
    expect(filterMenu(items, "tarik", "Kopi")).toEqual([]);
    expect(filterMenu(items, "zzz", "Semua")).toEqual([]);
  });
});

describe("formulir menu", () => {
  const cats = [{ id: id(9), name: "Kopi", sort: 0 }];
  it("bawaan menu baru: kategori pertama, pilihan Tidak, tampil Ya", () => {
    expect(newForm(cats)).toMatchObject({ id: null, name: "", price: "", categoryId: id(9), hasModifiers: false, active: true, photo: "" });
    expect(formFromItem(items[0]!)).toMatchObject({ id: id(1), name: "Kopi Susu", price: "10000", active: true });
  });
  it("galat sesuai teks desain, berurutan", () => {
    const f = { ...newForm(cats), name: "", price: "" };
    expect(validateForm(f, items)).toBe("Isi nama menu.");
    expect(validateForm({ ...f, name: "Latte" }, items)).toBe("Isi harga lebih dari Rp0.");
    expect(validateForm({ ...f, name: "Latte", price: "0" }, items)).toBe("Isi harga lebih dari Rp0.");
    expect(validateForm({ ...f, name: "kopi susu", price: "20000" }, items)).toBe("Nama menu sudah dipakai.");
    expect(validateForm({ ...f, name: "Latte", price: "26000" }, items)).toBeNull();
  });
  it("mengubah menu sendiri dengan nama sama bukan nama ganda", () => {
    expect(validateForm({ ...formFromItem(items[0]!), name: "KOPI SUSU" }, items)).toBeNull();
  });
});

describe("foto", () => {
  it("JPG atau PNG, maksimal 2 MB", () => {
    expect(checkPhoto({ size: 1000, type: "image/png" })).toBeNull();
    expect(checkPhoto({ size: 2 * 1024 * 1024, type: "image/jpeg" })).toBeNull();
    expect(checkPhoto({ size: 2 * 1024 * 1024 + 1, type: "image/jpeg" })).toBe("Ukuran foto maksimal 2 MB.");
    expect(checkPhoto({ size: 10, type: "image/gif" })).toBe("Foto harus berformat JPG atau PNG.");
  });
  it("teks galat dari kode server", () => {
    expect(errorText("name_taken")).toBe("Nama menu sudah dipakai.");
    expect(errorText("photo_size")).toBe("Ukuran foto maksimal 2 MB.");
    expect(errorText("error")).toBe("Menu belum tersimpan. Pastikan perangkat online, lalu coba lagi.");
  });
});

describe("navigasi menu", () => {
  it("hanya peran pemilik melihat Menu, di antara Ringkasan dan Audit", () => {
    expect(navFor("owner")).toEqual(["riwayat", "shift", "ringkasan", "menu", "pengguna", "pengaturan", "audit"]);
    expect(navFor("owner", true)[0]).toBe("beranda");
    expect(navFor("manager", true)[0]).toBe("beranda");
    expect(navFor("cashier", true)).not.toContain("beranda");
    expect(navFor("owner")).not.toContain("beranda");
    expect(navFor("cashier")).not.toContain("menu");
    expect(navFor("manager")).not.toContain("menu");
  });
});
