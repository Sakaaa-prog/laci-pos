import { formatJuta, formatRupiah, MONTH_SHORT, monthlyReportSchema, type MonthlyReport } from "@laci/shared";
import { db } from "../../db/schema";

export interface MonthBar {
  name: string;
  label: string;
  px: number;
  bg: string;
}

/** 12 batang seperti desain: tinggi maksimum 110 px (minimum 4 px), bulan berjalan hijau tua, label juta rupiah satu desimal. */
export function monthBars(r: MonthlyReport): MonthBar[] {
  const max = Math.max(1, ...r.months);
  return MONTH_SHORT.map((name, i) => ({ name, label: formatJuta(r.months[i]!), px: Math.max(4, Math.round((r.months[i]! / max) * 110)), bg: i + 1 === r.currentMonth ? "#0B6E4F" : "#5F8F7E" }));
}

export const monthTotalLabel = (r: MonthlyReport) => formatRupiah(r.months[r.currentMonth - 1] ?? 0);

const KEY = "monthlyReport";

export async function cachedMonthly(): Promise<MonthlyReport | null> {
  const r = monthlyReportSchema.safeParse((await db.meta.get(KEY))?.value);
  return r.success ? r.data : null;
}

export const saveMonthly = (r: MonthlyReport) => db.meta.put({ key: KEY, value: r });
