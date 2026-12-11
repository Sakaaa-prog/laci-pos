import { z } from "zod";


/** Jadwal shift bawaan dan "Atur sendiri" (teks persis desain Main.dc.html, layar Kelola pengguna). */
export type ScheduleKind = "pagi" | "siang" | "khusus";
export interface ScheduleValue {
  label: string;
  startMinute: number;
  endMinute: number;
}

export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (v: string) => parseInt(v.slice(0, 2), 10) * 60 + parseInt(v.slice(3), 10);

export const userScheduleInputSchema = z.object({ kind: z.enum(["pagi", "siang", "khusus"]), from: z.string().max(5).optional(), to: z.string().max(5).optional() });
export type UserScheduleInput = z.infer<typeof userScheduleInputSchema>;

/** Simpan pengguna: tambah (PIN wajib) atau ubah (PIN hanya bila diatur ulang). Pemilik tidak punya jadwal dan tidak dapat dinonaktifkan. */
export const userSaveRequestSchema = z.object({
  name: z.string().max(80),
  schedule: userScheduleInputSchema.nullable().optional(),
  pin: z.string().max(8).optional(),
  active: z.boolean().optional(),
});
export type UserSaveRequest = z.infer<typeof userSaveRequestSchema>;

const userRow = z.object({
  id: z.string().uuid(),
  name: z.string(),
  role: z.enum(["owner", "manager", "cashier"]),
  pinSalt: z.string(),
  pinHash: z.string(),
  active: z.boolean(),
  pinUnlockedAt: z.number().nullable(),
  schedule: z.object({ label: z.string(), startMinute: z.number().int(), endMinute: z.number().int() }).nullable(),
});

/** Balasan: baris pengguna seperti di snapshot (tanpa PIN apa pun selain hash PBKDF2 kasir untuk login offline) dan baris audit. */
export const userSaveResponseSchema = z.object({
  user: userRow,
  audit: z.object({
    id: z.string().uuid(),
    at: z.number(),
    actorId: z.string().uuid(),
    actorName: z.string(),
    action: z.enum(["user_create", "user_update", "pin_unlock"]),
    meta: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
  }),
});
export type UserSaveResponse = z.infer<typeof userSaveResponseSchema>;

export function scheduleFromInput(s: UserScheduleInput): ScheduleValue | "time_format" | "time_order" {
  if (s.kind === "pagi") return { label: "Pagi 07:00–15:00", startMinute: 420, endMinute: 900 };
  if (s.kind === "siang") return { label: "Siang 15:00–23:00", startMinute: 900, endMinute: 1380 };
  const from = s.from ?? "";
  const to = s.to ?? "";
  if (!HHMM.test(from) || !HHMM.test(to)) return "time_format";
  if (toMin(to) <= toMin(from)) return "time_order";
  return { label: `Khusus ${from}–${to}`, startMinute: toMin(from), endMinute: toMin(to) };
}

/** Jenis jadwal dari label tersimpan ("Pagi ...", "Siang ...", "Khusus 07:00–15:00"), beserta jam bila khusus. */
export function scheduleToInput(label: string | null | undefined): UserScheduleInput {
  if (label?.startsWith("Siang")) return { kind: "siang" };
  const m = /^Khusus (\d\d:\d\d)–(\d\d:\d\d)$/.exec(label ?? "");
  if (m) return { kind: "khusus", from: m[1], to: m[2] };
  return { kind: "pagi" };
}

/** PIN lemah: urutan 1234 atau 4321, atau empat angka yang sama. */
export const isWeakPin = (pin: string) => pin === "1234" || pin === "4321" || /^(\d)\1{3}$/.test(pin);

/** Teks desain (Main.dc.html). Galat server dipetakan ke teks yang sama lewat `userErrorText`. */
export const USER_TEXT = {
  nameRequired: "Isi nama pengguna.",
  nameTaken: "Nama pengguna sudah dipakai.",
  timeFormat: "Isi jam dengan format JJ:MM, misalnya 07:00.",
  timeOrder: "Jam selesai harus setelah jam mulai.",
  pinLength: "PIN harus 4 digit.",
  pinMismatch: "PIN dan pengulangannya tidak sama.",
  pinWeak: "PIN terlalu mudah ditebak. Hindari 1234 atau empat angka yang sama.",
  shiftOpen: (name: string) => `Tutup shift ${name} terlebih dahulu sebelum menonaktifkan.`,
  notSaved: "Pengguna belum tersimpan. Pastikan perangkat online, lalu coba lagi.",
  saved: "Pengguna disimpan.",
  unlockOffline: "PIN belum dibuka. Pastikan perangkat online, lalu coba lagi.",
  unlocked: (name: string) => `PIN ${name} dibuka. Silakan masuk kembali.`,
} as const;

export function userErrorText(code: string, name: string): string {
  switch (code) {
    case "name_required":
      return USER_TEXT.nameRequired;
    case "name_taken":
      return USER_TEXT.nameTaken;
    case "time_format":
      return USER_TEXT.timeFormat;
    case "time_order":
      return USER_TEXT.timeOrder;
    case "pin_length":
      return USER_TEXT.pinLength;
    case "pin_weak":
      return USER_TEXT.pinWeak;
    case "shift_open":
      return USER_TEXT.shiftOpen(name);
    default:
      return USER_TEXT.notSaved;
  }
}

export interface UserState {
  name: string;
  schedule: string | null;
  active: boolean;
}

/** Bagian perubahan untuk teks audit, kata persis desain ("jadwal Pagi 07:00–15:00 menjadi Siang 15:00–23:00"). */
export function userChanges(before: UserState, after: UserState, pinReset: boolean): string[] {
  const parts: string[] = [];
  if (before.name !== after.name) parts.push(`nama ${before.name} menjadi ${after.name}`);
  if (after.schedule && before.schedule !== after.schedule) parts.push(`jadwal ${before.schedule ?? "Akses penuh"} menjadi ${after.schedule}`);
  if (pinReset) parts.push("PIN diatur ulang");
  if (before.active !== after.active) parts.push(after.active ? "diaktifkan kembali" : "dinonaktifkan");
  return parts;
}
