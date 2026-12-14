import { z } from "zod";

/** Lebar kertas struk (mm). 58 mm memakai 32 kolom, 80 mm memakai 48 kolom. */
export const PAPER_WIDTHS = [58, 80] as const;
export type PaperWidth = (typeof PAPER_WIDTHS)[number];

/** Batas ukuran gambar QRIS (desain: "Ukuran foto maksimal 2 MB."). */
export const QRIS_MAX_BYTES = 2 * 1024 * 1024;

/** Pengaturan gerai seperti disimpan di server dan perangkat. `qrisUrl` relatif terhadap server API, null bila belum diatur. */
export const storeSettingsSchema = z.object({
  shopName: z.string(),
  address: z.string(),
  phone: z.string(),
  footer: z.string(),
  paperWidth: z.union([z.literal(58), z.literal(80)]),
  bank: z.string(),
  accountNo: z.string(),
  accountName: z.string(),
  qrisUrl: z.string().nullable(),
});
export type StoreSettings = z.infer<typeof storeSettingsSchema>;

/** Isi permintaan simpan: tanpa QRIS (gambar lewat rute sendiri). */
export const settingsInputSchema = z.object({
  shopName: z.string().max(80),
  address: z.string().max(160),
  phone: z.string().max(40),
  footer: z.string().max(120),
  paperWidth: z.union([z.literal(58), z.literal(80)]),
  bank: z.string().max(40),
  accountNo: z.string().max(40),
  accountName: z.string().max(80),
  /** ID baris audit dari klien: pengiriman ulang permintaan yang sama tidak menggandakan baris. */
  auditId: z.string().uuid(),
  /** Hapus gambar QRIS yang ada (diabaikan bila gambar baru ikut dikirim). */
  removeQris: z.boolean().optional(),
});
export type SettingsInput = z.infer<typeof settingsInputSchema>;

export const DEFAULT_PAPER_WIDTH: PaperWidth = 58;

export const emptySettings = (shopName = ""): StoreSettings => ({ shopName, address: "", phone: "", footer: "Terima kasih", paperWidth: DEFAULT_PAPER_WIDTH, bank: "", accountNo: "", accountName: "", qrisUrl: null });

/** Kode galat validasi dan teks persis desain Main.dc.html (layar Pengaturan). */
export const SETTINGS_ERRORS = {
  shop_required: "Isi nama gerai.",
  bank_required: "Isi nama bank.",
  account_no_invalid: "Nomor rekening hanya angka, 5 sampai 20 digit.",
  account_name_required: "Isi nama pemilik rekening.",
  qris_type: "Foto harus berformat JPG atau PNG.",
  qris_size: "Ukuran foto maksimal 2 MB.",
} as const;
export type SettingsErrorCode = keyof typeof SETTINGS_ERRORS;

/** Rapikan spasi tepi (nomor rekening dibiarkan apa adanya agar spasi terdeteksi sebagai tidak valid, seperti desain). */
export const trimSettings = <T extends Omit<SettingsInput, "auditId" | "removeQris">>(s: T): T => ({ ...s, shopName: s.shopName.trim(), address: s.address.trim(), phone: s.phone.trim(), footer: s.footer.trim(), bank: s.bank.trim(), accountName: s.accountName.trim() });

/** Urutan pemeriksaan sama dengan desain: nama gerai; bila salah satu isian rekening terisi, bank, nomor, lalu atas nama. */
export function validateSettings(raw: Omit<SettingsInput, "auditId" | "removeQris">): SettingsErrorCode | null {
  const n = trimSettings(raw);
  if (n.shopName === "") return "shop_required";
  if (n.accountNo !== "" || n.bank !== "" || n.accountName !== "") {
    if (n.bank === "") return "bank_required";
    if (!/^\d{5,20}$/.test(n.accountNo)) return "account_no_invalid";
    if (n.accountName === "") return "account_name_required";
  }
  return null;
}

/** Nomor rekening dikelompokkan 4 digit untuk ditampilkan ("1234 5678 90"). */
export const formatAccountNo = (no: string) => no.replace(/(\d{4})(?=\d)/g, "$1 ");

/** Rekening disamarkan untuk audit: hanya 4 digit terakhir ("••••7890"). */
export const maskAccountNo = (no: string) => `••••${no.slice(-4)}`;

/**
 * Daftar perubahan untuk log audit (teks desain). Nomor rekening dimasker dan isi QRIS tidak pernah dicatat.
 * `qrisChanged` diisi pemanggil (gambar tidak ikut dibandingkan di sini).
 */
export function settingsChanges(before: StoreSettings, after: Omit<SettingsInput, "auditId" | "removeQris">, qris: "same" | "set" | "removed"): string[] {
  const a = trimSettings(after);
  const parts: string[] = [];
  if (before.shopName !== a.shopName) parts.push(`nama gerai ${before.shopName} menjadi ${a.shopName}`);
  if (before.address !== a.address) parts.push("alamat struk");
  if (before.phone !== a.phone) parts.push("telepon struk");
  if (before.footer !== a.footer) parts.push("teks penutup struk");
  if (before.paperWidth !== a.paperWidth) parts.push(`lebar struk ${before.paperWidth} mm menjadi ${a.paperWidth} mm`);
  if (before.bank !== a.bank || before.accountNo !== a.accountNo || before.accountName !== a.accountName) {
    parts.push(a.accountNo === "" ? "rekening transfer dihapus" : `rekening transfer diubah (${a.bank} ${maskAccountNo(a.accountNo)})`);
  }
  if (qris === "set") parts.push("kode QRIS diganti");
  if (qris === "removed") parts.push("QRIS dihapus");
  return parts;
}

export const settingsSaveResponseSchema = z.object({
  settings: storeSettingsSchema,
  audit: z.object({ id: z.string().uuid(), at: z.number(), actorId: z.string().uuid(), actorName: z.string(), action: z.literal("settings_update"), meta: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) }),
});
export type SettingsSaveResponse = z.infer<typeof settingsSaveResponseSchema>;
