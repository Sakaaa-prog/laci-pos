import { businessDate } from "@laci/shared";
import type { TxRow } from "../../db/schema";

export const METHODS = ["tunai", "qris", "debit", "transfer"] as const;

export interface HourBar {
  hour: number;
  total: number;
  /** Jam berjalan ditandai warna lebih tua. */
  current: boolean;
}

export interface Summary {
  omzet: number;
  count: number;
  average: number;
  profit: number;
  hours: HourBar[];
  top: { name: string; qty: number; pct: number }[];
  methods: { method: (typeof METHODS)[number]; amount: number; pct: number }[];
}

const hourIn = (ms: number, timeZone: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(new Date(ms)));

/** "1,5 jt" / "45 rb" seperti di desain. */
export function shortRupiah(n: number): string {
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(".", ",")} jt` : `${Math.round(n / 1000)} rb`;
}

/**
 * Ringkasan hari ini dari transaksi (void tidak dihitung). Omzet = jumlah total setelah diskon. Laba kotor = omzet −
 * harga modal saat transaksi × kuantitas (harga modal ikut tersimpan di tiap baris, jadi perubahan harga modal
 * kemudian tidak mengubah angka lama). Grafik jam: 07 sampai 14 seperti desain, diperluas bila ada penjualan di luar rentang itu.
 */
export function summarize(all: TxRow[], timeZone: string, now = new Date()): Summary {
  const today = businessDate(now, timeZone);
  const live = all.filter((t) => t.status !== "void" && businessDate(new Date(t.createdAt), timeZone) === today);
  const omzet = live.reduce((a, t) => a + t.total, 0);
  const cost = live.reduce((a, t) => a + t.items.reduce((b, i) => b + i.cost * i.qty, 0), 0);

  const nowHour = hourIn(now.getTime(), timeZone);
  const saleHours = live.map((t) => hourIn(t.createdAt, timeZone));
  const from = Math.min(7, ...saleHours);
  const to = Math.max(14, nowHour, ...saleHours);
  const hours: HourBar[] = [];
  for (let h = from; h <= to; h++) hours.push({ hour: h, total: live.filter((t) => hourIn(t.createdAt, timeZone) === h).reduce((a, t) => a + t.total, 0), current: h === nowHour });

  const qty = new Map<string, number>();
  for (const t of live) for (const i of t.items) qty.set(i.name, (qty.get(i.name) ?? 0) + i.qty);
  const ranked = [...qty].map(([name, q]) => ({ name, qty: q })).sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name)).slice(0, 5);
  const max = ranked[0]?.qty ?? 1;
  const top = ranked.map((r) => ({ ...r, pct: Math.round((r.qty / max) * 100) }));

  const methods = METHODS.map((method) => {
    const amount = live.filter((t) => t.method === method).reduce((a, t) => a + t.total, 0);
    return { method, amount, pct: omzet ? Math.round((amount / omzet) * 100) : 0 };
  });

  return { omzet, count: live.length, average: live.length ? Math.round(omzet / live.length) : 0, profit: omzet - cost, hours, top, methods };
}
