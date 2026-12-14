import { describe, expect, it } from "vitest";
import { emptySettings, formatAccountNo, maskAccountNo, settingsChanges, validateSettings, SETTINGS_ERRORS } from "./settings";

const ok = { shopName: "Kedai", address: "", phone: "", footer: "", paperWidth: 58 as const, bank: "BCA", accountNo: "1234567890", accountName: "Kedai" };

describe("validasi pengaturan (teks desain)", () => {
  it("nama gerai wajib; rekening boleh kosong semuanya", () => {
    expect(validateSettings({ ...ok, shopName: "   " })).toBe("shop_required");
    expect(validateSettings({ ...ok, bank: "", accountNo: "", accountName: "" })).toBeNull();
  });
  it("bila salah satu isian rekening terisi: bank, nomor, lalu atas nama", () => {
    expect(validateSettings({ ...ok, bank: "" })).toBe("bank_required");
    expect(validateSettings({ ...ok, accountNo: "1234" })).toBe("account_no_invalid");
    expect(validateSettings({ ...ok, accountNo: "1".repeat(21) })).toBe("account_no_invalid");
    expect(validateSettings({ ...ok, accountNo: "12345" })).toBeNull();
    expect(validateSettings({ ...ok, accountNo: "1".repeat(20) })).toBeNull();
    expect(validateSettings({ ...ok, accountNo: "12a45" })).toBe("account_no_invalid");
    expect(validateSettings({ ...ok, accountName: " " })).toBe("account_name_required");
    expect(validateSettings({ ...ok, bank: "BCA", accountNo: "", accountName: "" })).toBe("account_no_invalid");
    expect(SETTINGS_ERRORS.account_no_invalid).toBe("Nomor rekening hanya angka, 5 sampai 20 digit.");
  });
});

describe("format rekening dan audit", () => {
  it("dikelompokkan 4 digit dan dimasker", () => {
    expect(formatAccountNo("1234567890")).toBe("1234 5678 90");
    expect(formatAccountNo("12345678")).toBe("1234 5678");
    expect(maskAccountNo("1234567890")).toBe("••••7890");
  });
  it("daftar perubahan: rekening dimasker dan tanpa isi QRIS", () => {
    const before = { ...emptySettings("Kedai Lama"), qrisUrl: "/media/x/y.png" };
    const parts = settingsChanges(before, { ...ok, footer: "Terima kasih", shopName: "Kedai Baru", address: "Jl. A", paperWidth: 80 }, "set");
    expect(parts).toEqual(["nama gerai Kedai Lama menjadi Kedai Baru", "alamat struk", "lebar struk 58 mm menjadi 80 mm", "rekening transfer diubah (BCA ••••7890)", "kode QRIS diganti"]);
    expect(parts.join()).not.toContain("1234567890");
    expect(settingsChanges(emptySettings("K"), { ...ok, footer: "Terima kasih", shopName: "K", bank: "", accountNo: "", accountName: "" }, "same")).toEqual([]);
  });
});
