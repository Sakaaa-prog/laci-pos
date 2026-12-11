import { businessDate } from "@laci/shared";
import type { TxRow } from "../../db/schema";

export type RiwayatFilter = "semua" | "tunai" | "nontunai" | "void";

export const FILTERS: [RiwayatFilter, string][] = [
  ["semua", "Semua"],
  ["tunai", "Tunai"],
  ["nontunai", "Non-tunai"],
  ["void", "Void"],
];

const match: Record<RiwayatFilter, (t: TxRow) => boolean> = {
  semua: () => true,
  tunai: (t) => t.method === "tunai" && t.status !== "void",
  nontunai: (t) => t.method !== "tunai" && t.status !== "void",
  void: (t) => t.status === "void",
};

/** Transaksi hari ini (tanggal bisnis di zona waktu gerai), milik kasir sendiri atau semua untuk pemilik, terbaru di atas. */
export function visibleTransactions(all: TxRow[], user: { id: string; role: string }, filter: RiwayatFilter, timeZone: string, now = new Date()): TxRow[] {
  const today = businessDate(now, timeZone);
  return all
    .filter((t) => businessDate(new Date(t.createdAt), timeZone) === today)
    .filter((t) => user.role !== "cashier" || t.cashierId === user.id)
    .filter(match[filter])
    .sort((a, b) => b.createdAt - a.createdAt || b.receiptNo - a.receiptNo);
}

export const METHOD_LABEL: Record<TxRow["method"], string> = { tunai: "Tunai", qris: "QRIS", debit: "Debit", transfer: "Transfer" };

/** Ringkasan item untuk baris riwayat: "2× Es Teh Manis, 1× Kopi Susu". */
export const itemSummary = (t: TxRow) => t.items.map((i) => `${i.qty}× ${i.name}`).join(", ");
