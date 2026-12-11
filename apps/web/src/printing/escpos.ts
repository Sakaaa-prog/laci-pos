import type { ReceiptLine } from "./receiptText";

const ESC = 0x1b;
const GS = 0x1d;

/**
 * Ganti karakter non-ASCII agar aman di code page bawaan printer: "×" menjadi "x", tanda hubung/kutip tipografis menjadi ASCII,
 * huruf beraksen diubah ke huruf dasar (é menjadi e), sisanya satu "?" per karakter (juga emoji).
 */
export const ascii = (s: string) =>
  s
    .replace(/×/g, "x")
    .replace(/[–—‑]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[·•]/g, "-")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e\n]/gu, "?");

/** Encoder ESC/POS untuk printer 58 mm: inisialisasi, rata tengah/kiri, tebal, umpan kertas, dan potong. */
export function encodeEscPos(lines: ReceiptLine[]): Uint8Array {
  const bytes: number[] = [ESC, 0x40]; // ESC @
  const push = (s: string) => bytes.push(...new TextEncoder().encode(ascii(s)));
  for (const l of lines) {
    bytes.push(ESC, 0x61, l.align === "center" ? 1 : 0); // ESC a n
    bytes.push(ESC, 0x45, l.bold ? 1 : 0); // ESC E n
    push(l.text);
    bytes.push(0x0a);
  }
  bytes.push(ESC, 0x45, 0, ESC, 0x61, 0);
  bytes.push(0x0a, 0x0a, 0x0a); // umpan
  bytes.push(GS, 0x56, 0x00); // GS V 0: potong
  return Uint8Array.from(bytes);
}
