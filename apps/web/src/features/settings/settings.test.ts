import { describe, expect, it } from "vitest";
import { emptySettings } from "@laci/shared";
import type { TxRow } from "../../db/schema";
import { receiptLines } from "../../printing/receiptText";
import { checkQris, formFromSettings, isDirty, receiptExtras, settingsProblem } from "./settings";

const saved = { ...emptySettings("Kedai Pelita"), address: "Jl. A", bank: "BCA", accountNo: "1234567890", accountName: "Kedai Pelita" };
const tx = { id: "t", shiftId: "s", registerId: "r", receiptNo: 7, cashierId: "c", cashierName: "Dimas", createdAt: Date.UTC(2026, 11, 11, 6, 52), discountPercent: 0, subtotal: 22000, discount: 0, total: 22000, status: "completed", method: "tunai", reference: null, tendered: 22000, items: [{ id: "i", productId: "p", name: "Kopi Susu", detail: null, unitPrice: 22000, qty: 1, lineTotal: 22000, modifiers: [] }], sync: "synced" } as unknown as TxRow;

describe("formulir pengaturan", () => {
  it("tombol simpan aktif hanya bila ada perubahan (spasi tepi tidak dihitung)", () => {
    const f = formFromSettings(saved);
    expect(isDirty(f, saved)).toBe(false);
    expect(isDirty({ ...f, shopName: "  Kedai Pelita " }, saved)).toBe(false);
    expect(isDirty({ ...f, shopName: "Lain" }, saved)).toBe(true);
    expect(isDirty({ ...f, paperWidth: 80 }, saved)).toBe(true);
    expect(isDirty({ ...f, qris: "" , qrisFile: new File(["x"], "q.png")}, saved)).toBe(true);
    expect(isDirty({ ...f, qris: "/media/a/b.png" }, saved)).toBe(true);
  });
  it("teks galat desain", () => {
    const f = formFromSettings(saved);
    expect(settingsProblem({ ...f, shopName: "" })).toBe("Isi nama gerai.");
    expect(settingsProblem({ ...f, accountNo: "12" })).toBe("Nomor rekening hanya angka, 5 sampai 20 digit.");
    expect(settingsProblem(f)).toBeNull();
  });
  it("gambar QRIS: JPG atau PNG, maksimal 2 MB", () => {
    expect(checkQris({ type: "image/gif", size: 10 })).toBe("Foto harus berformat JPG atau PNG.");
    expect(checkQris({ type: "image/png", size: 2 * 1024 * 1024 + 1 })).toBe("Ukuran foto maksimal 2 MB.");
    expect(checkQris({ type: "image/jpeg", size: 2 * 1024 * 1024 })).toBeNull();
  });
});

describe("struk memakai pengaturan", () => {
  it("alamat, telepon, penutup tampil; kosong disembunyikan; lebar 80 mm = 48 kolom", () => {
    const full = receiptLines(tx, "#1007", "Kedai Pelita", "Asia/Makassar", 32, { address: "Jl. A", phone: "0411 555", footer: "Sampai jumpa" }).map((l) => l.text);
    expect(full.slice(0, 4)).toEqual(["KEDAI PELITA", "Jl. A", "Telp 0411 555", "-".repeat(32)]);
    expect(full.at(-1)).toBe("Sampai jumpa");
    const bare = receiptLines(tx, "#1007", "Kedai Pelita", "Asia/Makassar", 32, { address: "", phone: "", footer: "" }).map((l) => l.text);
    expect(bare[1]).toBe("-".repeat(32));
    expect(bare.at(-1)).toBe("-".repeat(32));
    expect(receiptLines(tx, "#1007", "K", "Asia/Makassar").at(-1)?.text).toBe("Terima kasih");
    expect(receiptExtras({ ...saved, paperWidth: 80 }).cols).toBe(48);
    expect(receiptExtras(saved).cols).toBe(32);
    expect(receiptExtras(undefined)).toEqual({});
  });
});
