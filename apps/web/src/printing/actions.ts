import type { TxRow } from "../db/schema";
import { encodeEscPos } from "./escpos";
import { receiptLines, type ReceiptInfo, receiptPlain, whatsappUrl } from "./receiptText";
import { getPrinter } from "./transport";

export interface ReceiptCtx {
  tx: TxRow;
  label: string;
  tenantName: string;
  timeZone: string;
  /** Lebar kertas dalam kolom: 32 (58 mm, bawaan) atau 48 (80 mm). */
  cols?: number;
  /** Alamat, telepon, dan penutup dari Pengaturan gerai. */
  info?: ReceiptInfo;
}

/** Cetak struk. Mengembalikan true bila terkirim ke printer; kegagalan hanya dilaporkan, tidak mengubah transaksi. */
export async function printReceipt(c: ReceiptCtx, printer = getPrinter()): Promise<boolean> {
  try {
    await printer.print(encodeEscPos(receiptLines(c.tx, c.label, c.tenantName, c.timeZone, c.cols, c.info)));
    return true;
  } catch {
    return false;
  }
}

/** Buka WhatsApp dengan teks struk. */
export function shareReceiptWhatsapp(c: ReceiptCtx, open: (url: string) => void = (u) => void window.open(u, "_blank", "noopener")) {
  open(whatsappUrl(receiptPlain(receiptLines(c.tx, c.label, c.tenantName, c.timeZone, c.cols, c.info))));
}
