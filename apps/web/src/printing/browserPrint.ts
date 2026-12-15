import { ascii } from "./escpos";
import { COLS_80, type ReceiptLine } from "./receiptText";

/** Lebar kertas (mm) dan lebar cetak efektif (kertas dikurangi margin printer). */
const paperMm = (cols: number) => (cols >= COLS_80 ? 80 : 58);
const printableMm = (cols: number) => paperMm(cols) - 4;

/** CSS cetak: hanya struk yang tercetak, tanpa header/footer peramban (margin halaman 0), font monospasi yang memuat tepat `cols` kolom. */
export function printCss(cols: number): string {
  const w = paperMm(cols);
  return [
    "#laci-print-root{display:none}",
    "@media print{",
    `@page{size:${w}mm auto;margin:0}`,
    "html,body{margin:0!important;padding:0!important;background:#fff!important}",
    "body>*:not(#laci-print-root){display:none!important}",
    `#laci-print-root{display:block!important;box-sizing:border-box;width:${w}mm;padding:2mm;color:#000;background:#fff;font-family:"Courier New",Courier,monospace;font-size:calc(${printableMm(cols)}mm / ${cols} / 0.6);line-height:1.25}`,
    "#laci-print-root div{white-space:pre-wrap;overflow-wrap:anywhere;min-height:1.25em}",
    "}",
  ].join("");
}

/** Satu baris struk menjadi teks cetak: ASCII saja, tiap baris dipotong rapi ke `cols` kolom (baris dalam teks sudah dibungkus oleh pembuat struk). */
export function printRows(line: ReceiptLine, cols: number): string[] {
  return ascii(line.text)
    .split("\n")
    .map((r) => r.slice(0, cols));
}

/** Bangun simpul struk (tanpa innerHTML, jadi nama menu tidak dapat menyisipkan markup). */
export function buildPrintRoot(lines: ReceiptLine[], cols: number, doc: Document = document): HTMLElement {
  const root = doc.createElement("div");
  root.id = "laci-print-root";
  for (const l of lines) {
    for (const row of printRows(l, cols)) {
      const el = doc.createElement("div");
      el.textContent = row;
      if (l.align === "center") el.style.textAlign = "center";
      if (l.bold) el.style.fontWeight = "700";
      root.append(el);
    }
  }
  return root;
}

/** Cetak lewat dialog cetak peramban (printer sistem, termasuk printer Bluetooth Classic yang dipasangkan di Android/Windows). */
export function browserPrint(lines: ReceiptLine[], cols: number, win: Window = window): void {
  const doc = win.document;
  const style = doc.createElement("style");
  style.id = "laci-print-style";
  style.textContent = printCss(cols);
  const root = buildPrintRoot(lines, cols, doc);
  doc.head.append(style);
  doc.body.append(root);
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    win.removeEventListener("afterprint", cleanup);
    style.remove();
    root.remove();
  };
  win.addEventListener("afterprint", cleanup);
  setTimeout(cleanup, 120_000); // jaga-jaga bila peramban tidak mengirim afterprint
  win.print();
}
