import { formatRupiah } from "./money";

export type PayMethod = "tunai" | "qris" | "debit" | "transfer";

export interface ShiftTx {
  method: PayMethod;
  total: number;
  status: "completed" | "void";
}
export interface ShiftMovement {
  direction: "in" | "out";
  amount: number;
}

export interface ShiftSummary {
  modal: number;
  tunai: number;
  cashIn: number;
  /** Negatif atau nol, seperti di desain. */
  cashOut: number;
  expected: number;
  nonTunai: Record<"qris" | "debit" | "transfer", { amount: number; count: number }>;
  nonTunaiTotal: number;
  sales: number;
}

/** Ringkasan shift sesuai desain: saldo seharusnya = modal + penjualan tunai + kas masuk − kas keluar. Transaksi void tidak dihitung. */
export function shiftSummary(modal: number, txs: ShiftTx[], movements: ShiftMovement[]): ShiftSummary {
  const live = txs.filter((t) => t.status !== "void");
  const sum = (m: PayMethod) => live.filter((t) => t.method === m).reduce((a, t) => a + t.total, 0);
  const cnt = (m: PayMethod) => live.filter((t) => t.method === m).length;
  const tunai = sum("tunai");
  const cashIn = movements.filter((g) => g.direction === "in").reduce((a, g) => a + g.amount, 0);
  const cashOut = -movements.filter((g) => g.direction === "out").reduce((a, g) => a + g.amount, 0);
  const nonTunai = { qris: { amount: sum("qris"), count: cnt("qris") }, debit: { amount: sum("debit"), count: cnt("debit") }, transfer: { amount: sum("transfer"), count: cnt("transfer") } };
  const nonTunaiTotal = nonTunai.qris.amount + nonTunai.debit.amount + nonTunai.transfer.amount;
  return { modal, tunai, cashIn, cashOut, expected: modal + tunai + cashIn + cashOut, nonTunai, nonTunaiTotal, sales: tunai + nonTunaiTotal };
}

/** Teks selisih kas persis seperti desain. */
export function cashDiff(counted: number, expected: number): { kind: "ok" | "short" | "over"; text: string; diff: number } {
  const diff = counted - expected;
  if (diff === 0) return { kind: "ok", text: "Sesuai. Tidak ada selisih kas.", diff };
  if (diff < 0) return { kind: "short", text: `Selisih kurang ${formatRupiah(-diff)} dari saldo seharusnya`, diff };
  return { kind: "over", text: `Selisih lebih ${formatRupiah(diff)} dari saldo seharusnya`, diff };
}
