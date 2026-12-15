import type { TxRow } from "../db/schema";
import { encodeEscPos } from "./escpos";
import { COLS, receiptLines, type ReceiptInfo, receiptPlain, whatsappUrl } from "./receiptText";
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

/**
 * Cetak struk dengan jalur cadangan: printer Bluetooth BLE dulu; bila tidak ada atau gagal (mis. printer Bluetooth Classic yang tidak bisa dipakai Web Bluetooth),
 * dialog cetak peramban dibuka dengan struk lebar 58/80 mm. Modul cetak browser dimuat malas.
 */
export async function printReceiptWithFallback(c: ReceiptCtx, printer = getPrinter()): Promise<"bluetooth" | "browser" | "failed"> {
  if (await printReceipt(c, printer)) return "bluetooth";
  try {
    const { browserPrint } = await import("./browserPrint");
    browserPrint(receiptLines(c.tx, c.label, c.tenantName, c.timeZone, c.cols, c.info), c.cols ?? COLS, window);
    return "browser";
  } catch {
    return "failed";
  }
}

/** Buka WhatsApp dengan teks struk. */
export function shareReceiptWhatsapp(c: ReceiptCtx, open: (url: string) => void = (u) => void window.open(u, "_blank", "noopener")) {
  open(whatsappUrl(receiptPlain(receiptLines(c.tx, c.label, c.tenantName, c.timeZone, c.cols, c.info))));
}
