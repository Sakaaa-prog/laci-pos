import { formatRupiah } from "@laci/shared";
import type { TxRow } from "../db/schema";
import { receiptTime } from "../features/riwayat/Receipt";
import { METHOD_LABEL } from "../features/riwayat/filter";

export const COLS = 32; // 58 mm, huruf standar

export interface ReceiptLine {
  text: string;
  align?: "left" | "center";
  bold?: boolean;
}

const twoCol = (l: string, r: string) => (l.length + r.length + 1 > COLS ? `${l}\n${r.padStart(COLS)}` : l + r.padStart(COLS - l.length));
const rule = "-".repeat(COLS);

/** Tata letak struk sama dengan desain Main: usaha di tengah, garis putus, nomor dan waktu, Kasir, item, TOTAL, Bayar, Ref, VOID, Terima kasih. */
export function receiptLines(tx: TxRow, label: string, tenantName: string, timeZone: string): ReceiptLine[] {
  const out: ReceiptLine[] = [
    { text: tenantName.toUpperCase(), align: "center", bold: true },
    { text: rule },
    { text: twoCol(label, receiptTime(tx.createdAt, timeZone)) },
    { text: `Kasir: ${tx.cashierName}` },
    { text: rule },
  ];
  for (const i of tx.items) {
    out.push({ text: i.name });
    out.push({ text: twoCol(`${i.qty} x ${formatRupiah(i.unitPrice)}`, formatRupiah(i.lineTotal)) });
  }
  out.push({ text: rule });
  out.push({ text: twoCol("TOTAL", formatRupiah(tx.total)), bold: true });
  out.push({ text: twoCol("Bayar", METHOD_LABEL[tx.method].toUpperCase()) });
  if (tx.reference) out.push({ text: `Ref: ${tx.reference}` });
  if (tx.status === "void") out.push({ text: "*** VOID ***", align: "center", bold: true });
  out.push({ text: rule });
  out.push({ text: "Terima kasih", align: "center" });
  return out;
}

/** Teks polos untuk WhatsApp (wa.me hanya membawa teks, tanpa lampiran). */
export const receiptPlain = (lines: ReceiptLine[]) => lines.map((l) => l.text).join("\n");

/** Tautan wa.me dengan teks struk, tanpa nomor tujuan (kasir memilih penerima di WhatsApp). */
export const whatsappUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
