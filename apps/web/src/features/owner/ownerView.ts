import { formatRupiah, type OwnerPeriod, type OwnerReport } from "@laci/shared";

export type Period = "today" | "week";

export const PERIOD_LABEL: Record<Period, string> = { today: "hari ini", week: "7 hari terakhir" };

/** Baris "Laci ..." per gerai (teks dari desain Owner). */
export function cashLine(p: OwnerPeriod, period: Period): string {
  if (period === "week") return p.cash.count === 0 ? "Tidak ada selisih laci" : `${p.cash.count} selisih laci dalam 7 hari`;
  if (p.cash.count === 0) return "Laci pas, tidak ada selisih";
  return [p.cash.short > 0 ? `Selisih laci kurang ${formatRupiah(p.cash.short)}` : "", p.cash.over > 0 ? `Selisih laci lebih ${formatRupiah(p.cash.over)}` : ""].filter(Boolean).join(" · ");
}

export const bestLine = (p: OwnerPeriod) => (p.best ? `${p.best.name} (${p.best.qty})` : "—");

export interface Alert {
  tone: "danger" | "warn";
  text: string;
}

/** "Perlu tindak lanjut": selisih kas kurang dulu, lalu void yang menunggu (urutan desain). */
export function alerts(r: OwnerReport): Alert[] {
  return [
    ...r.shortfalls.map((s): Alert => ({ tone: "danger", text: `${s.outlet}: selisih kas kurang ${formatRupiah(s.amount)} pada shift ${s.cashier}. Tinjau laporan shift untuk rinciannya.` })),
    ...r.pendingVoids.map((v): Alert => ({ tone: "warn", text: `${v.outlet}: ${v.count} permintaan void hari ini menunggu tinjauan di log audit.` })),
  ];
}

export function totals(r: OwnerReport, period: Period) {
  const rows = r.outlets.map((o) => o[period]);
  return { omzet: rows.reduce((a, p) => a + p.omzet, 0), trx: rows.reduce((a, p) => a + p.trx, 0), outlets: r.outlets.length };
}
