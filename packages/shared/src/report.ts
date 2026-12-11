import { z } from "zod";

const n = z.number().int();
const period = z.object({
  omzet: n,
  trx: n,
  best: z.object({ name: z.string(), qty: n }).nullable(),
  /** Selisih laci pada shift yang ditutup dalam periode: jumlah shift berselisih, total kurang dan total lebih (rupiah, positif). */
  cash: z.object({ count: n, short: n, over: n }),
});
export const ownerVoidSchema = z.object({
  id: z.string().uuid(),
  /** Label struk ("#2041", atau "L2-#2041" bila gerai punya lebih dari satu laci). */
  receipt: z.string(),
  outlet: z.string(),
  timeZone: z.string(),
  requestedAt: z.number(),
  cashier: z.string(),
  method: z.enum(["tunai", "qris", "debit", "transfer"]),
  total: n,
  /** "2× Nasi Goreng, 1× Es Teh Manis" */
  items: z.string(),
  reason: z.string(),
  status: z.enum(["pending", "approved", "rejected"]),
  decidedAt: z.number().nullable(),
});
export type OwnerVoid = z.infer<typeof ownerVoidSchema>;
export const ownerReportSchema = z.object({
  outlets: z.array(z.object({ id: z.string(), name: z.string(), today: period, week: period })),
  /** Selisih kas kurang pada shift yang ditutup hari ini. */
  shortfalls: z.array(z.object({ outlet: z.string(), cashier: z.string(), amount: n })),
  /** Permintaan void lintas gerai: semua yang menunggu keputusan, ditambah yang diputuskan 24 jam terakhir; urut waktu pengajuan. */
  voids: z.array(ownerVoidSchema),
});
export type OwnerReport = z.infer<typeof ownerReportSchema>;
export type OwnerPeriod = z.infer<typeof period>;

/** Omzet per bulan untuk tahun berjalan (tanggal bisnis di zona waktu gerai; void tidak dihitung). `months[0]` = Januari. */
export const monthlyReportSchema = z.object({
  year: z.number().int(),
  /** Bulan berjalan di zona waktu gerai, 1 sampai 12. */
  currentMonth: z.number().int().min(1).max(12),
  months: z.array(n).length(12),
});
export type MonthlyReport = z.infer<typeof monthlyReportSchema>;

export const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

/** Label grafik bulanan: juta rupiah satu desimal, koma sebagai pemisah ("34,0"). */
export function formatJuta(rupiah: number): string {
  const tenths = Math.round(rupiah / 100_000);
  return `${Math.trunc(tenths / 10)},${Math.abs(tenths % 10)}`;
}
