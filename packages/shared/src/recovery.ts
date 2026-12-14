import { z } from "zod";
import { isWeakPin } from "./users";

/** Alfabet kode pemulihan: 32 karakter tanpa yang mudah tertukar (0, O, 1, I). 32 membagi 256, jadi pemetaan byte acak tidak bias. */
export const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const RECOVERY_CODE_LENGTH = 12;
/** Percobaan salah per tenant sebelum kunci, dan lamanya kunci (menit). */
export const RECOVERY_MAX_FAILED = 5;
export const RECOVERY_LOCK_MINUTES = 15;

/** Huruf besar dan tanda hubung per 4 karakter ("ab3k..." menjadi "AB3K-..."); karakter di luar huruf/angka dibuang. */
export function formatRecoveryCode(input: string): string {
  const d = input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, RECOVERY_CODE_LENGTH);
  return d.replace(/(.{4})(?=.)/g, "$1-");
}
/** Bentuk tersimpan/diverifikasi: 12 karakter tanpa tanda hubung, atau null bila bukan kode yang sah. */
export function normalizeRecoveryCode(input: string): string | null {
  const d = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return d.length === RECOVERY_CODE_LENGTH && [...d].every((c) => RECOVERY_ALPHABET.includes(c)) ? d : null;
}

/** Teks persis desain Main.dc.html (dialog "Pulihkan akses pemilik"). */
export const RECOVERY_TEXT = {
  offline: "Pemulihan PIN memerlukan koneksi internet.",
  noCode: "Kode pemulihan belum dibuat. Hubungi penyedia Laci untuk mengatur ulang PIN pemilik.",
  badCode: (left: number) => `Kode pemulihan tidak sesuai. Sisa percobaan ${left}.`,
  pinLength: "PIN harus 4 digit.",
  pinMismatch: "PIN dan pengulangannya tidak sama.",
  pinWeak: "PIN terlalu mudah ditebak. Hindari 1234 atau empat angka yang sama.",
  lockedIn: (mmss: string) => `Terlalu banyak percobaan. Coba lagi dalam ${mmss}.`,
  doneNotice: "PIN pemilik diganti. Kode pemulihan lama sudah tidak berlaku; buat kode baru di layar Pengaturan setelah masuk.",
  doneToast: "PIN pemilik diganti. Masuk dengan PIN baru.",
  createOffline: "Kode pemulihan belum dibuat. Pastikan perangkat online, lalu coba lagi.",
  copied: "Kode pemulihan disalin.",
} as const;

/** Urutan pemeriksaan PIN baru sama dengan desain: panjang, kecocokan, lalu kelemahan. Mengembalikan kode galat atau null. */
export function checkRecoveryPin(pin: string, pin2: string): "pin_length" | "pin_mismatch" | "pin_weak" | null {
  if (!/^\d{4}$/.test(pin)) return "pin_length";
  if (pin !== pin2) return "pin_mismatch";
  if (isWeakPin(pin)) return "pin_weak";
  return null;
}

export const recoverRequestSchema = z.object({ code: z.string().max(40), pin: z.string().max(8), pin2: z.string().max(8) });
export type RecoverRequest = z.infer<typeof recoverRequestSchema>;

export const recoveryStatusSchema = z.object({ createdAt: z.number().nullable() });
export type RecoveryStatus = z.infer<typeof recoveryStatusSchema>;
export const recoveryCreateResponseSchema = z.object({ code: z.string(), createdAt: z.number() });
export type RecoveryCreateResponse = z.infer<typeof recoveryCreateResponseSchema>;
