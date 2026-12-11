import { formatRupiah } from "@laci/shared";
import type { TxRow } from "../db/schema";
import { receiptTime } from "../features/riwayat/Receipt";
import { METHOD_LABEL } from "../features/riwayat/filter";

/** Lebar kertas dalam kolom huruf standar: 58 mm = 32 kolom, 80 mm = 48 kolom. */
export const COLS_58 = 32;
export const COLS_80 = 48;
export const COLS = COLS_58;

export interface ReceiptLine {
  text: string;
  align?: "left" | "center";
  bold?: boolean;
}

/** Bungkus teks per kata agar tiap baris ≤ `cols`; kata yang lebih panjang dari satu baris dipotong. */
export function wrapText(text: string, cols: number): string[] {
  const rows: string[] = [];
  let cur = "";
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    let word = raw;
    while (word.length > cols) {
      if (cur) {
        rows.push(cur);
        cur = "";
      }
      rows.push(word.slice(0, cols));
      word = word.slice(cols);
    }
    if (!cur) cur = word;
    else if (cur.length + 1 + word.length <= cols) cur += ` ${word}`;
    else {
      rows.push(cur);
      cur = word;
    }
  }
  if (cur) rows.push(cur);
  return rows.length ? rows : [""];
}

/** Kiri dan kanan dalam satu baris; bila tidak muat, kiri dibungkus dan kanan rata kanan di baris sendiri. */
const twoCol = (l: string, r: string, cols: number) => {
  if (l.length + r.length + 1 <= cols) return l + r.padStart(cols - l.length);
  const rows = wrapText(l, cols);
  const last = rows[rows.length - 1]!;
  if (last.length + r.length + 1 <= cols) rows[rows.length - 1] = last + r.padStart(cols - last.length);
  else rows.push(r.padStart(cols));
  return rows.join("\n");
};

/** Tata letak struk sama dengan desain Main: usaha di tengah, garis putus, nomor dan waktu, Kasir, item, TOTAL, Bayar, Ref, VOID, Terima kasih. */
export function receiptLines(tx: TxRow, label: string, tenantName: string, timeZone: string, cols: number = COLS): ReceiptLine[] {
  const rule = "-".repeat(cols);
  const out: ReceiptLine[] = [];
  /** Teks panjang dibungkus per kata agar tidak terpotong tak terduga di printer. */
  const add = (text: string, extra: Partial<ReceiptLine> = {}) => {
    for (const row of wrapText(text, cols)) out.push({ text: row, ...extra });
  };
  add(tenantName.toUpperCase(), { align: "center", bold: true });
  out.push({ text: rule });
  out.push({ text: twoCol(label, receiptTime(tx.createdAt, timeZone), cols) });
  add(`Kasir: ${tx.cashierName}`);
  out.push({ text: rule });
  for (const i of tx.items) {
    add(i.name);
    out.push({ text: twoCol(`${i.qty} x ${formatRupiah(i.unitPrice)}`, formatRupiah(i.lineTotal), cols) });
  }
  out.push({ text: rule });
  out.push({ text: twoCol("TOTAL", formatRupiah(tx.total), cols), bold: true });
  out.push({ text: twoCol("Bayar", METHOD_LABEL[tx.method].toUpperCase(), cols) });
  if (tx.reference) add(`Ref: ${tx.reference}`);
  if (tx.status === "void") out.push({ text: "*** VOID ***", align: "center", bold: true });
  out.push({ text: rule });
  out.push({ text: "Terima kasih", align: "center" });
  return out;
}

/** Teks polos untuk WhatsApp (wa.me hanya membawa teks, tanpa lampiran). */
export const receiptPlain = (lines: ReceiptLine[]) => lines.map((l) => l.text).join("\n");

/** Tautan wa.me dengan teks struk, tanpa nomor tujuan (kasir memilih penerima di WhatsApp). */
export const whatsappUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
