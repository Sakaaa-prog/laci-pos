import { formatClock, formatRupiah, type OwnerPeriod, type OwnerReport, type OwnerVoid } from "@laci/shared";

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

/** "Perlu tindak lanjut": selisih kas kurang (void menunggu kini punya bagian sendiri, sesuai desain terbaru). */
export function alerts(r: OwnerReport): Alert[] {
  return r.shortfalls.map((s): Alert => ({ tone: "danger", text: `${s.outlet}: selisih kas kurang ${formatRupiah(s.amount)} pada shift ${s.cashier}. Tinjau laporan shift untuk rinciannya.` }));
}

/** Teks bagian "Void menunggu persetujuan" dan lembar PIN pemilik (Owner.dc.html). */
export const VOID_TEXT = {
  title: "Void menunggu persetujuan",
  none: "Tidak ada permintaan void.",
  approve: "Setujui",
  reject: "Tolak",
  reasonLabel: "Alasan: ",
  sheetTitle: "Masukkan PIN pemilik",
  cancel: "Batal",
  sheetInfo: (decision: "approve" | "reject", v: OwnerVoid) => `${decision === "approve" ? "Setujui void " : "Tolak void "}${v.receipt} (${formatRupiah(v.total)}) di ${v.outlet}.`,
  badPin: (left: number) => `PIN salah. Sisa percobaan ${left}.`,
  approved: (receipt: string) => `Void ${receipt} disetujui.`,
  rejected: (receipt: string) => `Permintaan void ${receipt} ditolak. Transaksi tetap aktif.`,
} as const;

export const pendingCount = (r: OwnerReport) => r.voids.filter((v) => v.status === "pending").length;

export const METHOD_NAME = { tunai: "Tunai", qris: "QRIS", debit: "Debit", transfer: "Transfer" } as const;

/** "#2041 · Tamalanrea" dan "12:12 · Kasir Bima Saputra · Tunai". */
export const voidHead = (v: OwnerVoid) => `${v.receipt} · ${v.outlet}`;
export const voidMeta = (v: OwnerVoid) => `${formatClock(new Date(v.requestedAt), v.timeZone)} · Kasir ${v.cashier} · ${METHOD_NAME[v.method]}`;
/** Status kartu yang sudah diputuskan; null bila masih menunggu. */
export function voidStatus(v: OwnerVoid): string | null {
  if (v.status === "pending") return null;
  const at = v.decidedAt == null ? "" : formatClock(new Date(v.decidedAt), v.timeZone);
  return v.status === "approved" ? `Void disetujui · ${at}` : `Ditolak · ${at} · transaksi tetap aktif`;
}

export function totals(r: OwnerReport, period: Period) {
  const rows = r.outlets.map((o) => o[period]);
  return { omzet: rows.reduce((a, p) => a + p.omzet, 0), trx: rows.reduce((a, p) => a + p.trx, 0), outlets: r.outlets.length };
}
