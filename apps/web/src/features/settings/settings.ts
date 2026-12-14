import { useLiveQuery } from "dexie-react-hooks";
import { PAPER_WIDTHS, QRIS_MAX_BYTES, SETTINGS_ERRORS, validateSettings, storeSettingsSchema, type PaperWidth, type SettingsErrorCode, type StoreSettings } from "@laci/shared";
import { db, type LaciDB } from "../../db/schema";
import { COLS_58, COLS_80, type ReceiptInfo } from "../../printing/receiptText";

/** Pengaturan gerai terakhir dari server (dibawa lewat snapshot, jadi tersedia offline). */
export async function readSettings(d: LaciDB = db): Promise<StoreSettings | undefined> {
  const r = storeSettingsSchema.safeParse((await d.meta.get("settings"))?.value);
  return r.success ? r.data : undefined;
}

export const useStoreSettings = (): StoreSettings | undefined => useLiveQuery(() => readSettings(), []);

/** Identitas dan lebar kertas struk dari pengaturan (undefined bila belum pernah ditarik). */
export function receiptExtras(s: StoreSettings | undefined): { info?: ReceiptInfo; cols?: number } {
  if (!s) return {};
  return { info: { address: s.address, phone: s.phone, footer: s.footer }, cols: s.paperWidth === 80 ? COLS_80 : COLS_58 };
}

/** Isian formulir (semua teks); gambar QRIS dikelola terpisah: berkas baru, atau dibuang. */
export interface SettingsForm {
  shopName: string;
  phone: string;
  address: string;
  footer: string;
  paperWidth: PaperWidth;
  bank: string;
  accountNo: string;
  accountName: string;
  /** Pratinjau yang tampil (alamat server atau blob lokal); "" bila tidak ada. */
  qris: string;
  /** Berkas QRIS baru yang belum diunggah. */
  qrisFile: File | null;
}

export const formFromSettings = (s: StoreSettings): SettingsForm => ({
  shopName: s.shopName, phone: s.phone, address: s.address, footer: s.footer, paperWidth: s.paperWidth, bank: s.bank, accountNo: s.accountNo, accountName: s.accountName, qris: s.qrisUrl ?? "", qrisFile: null,
});

/** Ada perubahan terhadap yang tersimpan? Teks dibandingkan setelah dirapikan, seperti saat disimpan. */
export function isDirty(form: SettingsForm, saved: StoreSettings): boolean {
  return (
    form.shopName.trim() !== saved.shopName || form.phone.trim() !== saved.phone || form.address.trim() !== saved.address || form.footer.trim() !== saved.footer || form.paperWidth !== saved.paperWidth ||
    form.bank.trim() !== saved.bank || form.accountNo !== saved.accountNo || form.accountName.trim() !== saved.accountName || form.qrisFile !== null || form.qris !== (saved.qrisUrl ?? "")
  );
}

export const OFFLINE_SAVE = "Pengaturan belum tersimpan. Pastikan perangkat online, lalu coba lagi.";
export const SAVED = "Pengaturan disimpan.";

/** Teks galat desain untuk hasil validasi, atau null. */
export function settingsProblem(form: SettingsForm): string | null {
  const code = validateSettings({ shopName: form.shopName, address: form.address, phone: form.phone, footer: form.footer, paperWidth: form.paperWidth, bank: form.bank, accountNo: form.accountNo, accountName: form.accountName });
  return code ? SETTINGS_ERRORS[code] : null;
}

/** Teks galat untuk kode dari server (selain jaringan). */
export function serverErrorText(code: string): string {
  return code in SETTINGS_ERRORS ? SETTINGS_ERRORS[code as SettingsErrorCode] : OFFLINE_SAVE;
}

/** Berkas gambar QRIS: JPG atau PNG, maksimal 2 MB. Mengembalikan teks galat atau null. */
export function checkQris(file: { size: number; type: string }): string | null {
  if (file.type !== "image/jpeg" && file.type !== "image/png") return SETTINGS_ERRORS.qris_type;
  if (file.size > QRIS_MAX_BYTES) return SETTINGS_ERRORS.qris_size;
  return null;
}

export const PAPER_OPTIONS = PAPER_WIDTHS.map((w) => ({ width: w, label: `${w} mm` }));
