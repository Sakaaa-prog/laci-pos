import { cartTotals, formatRupiah, type PayMethod } from "@laci/shared";
import { addLine, changeQty, defaultSelection, optionLabel, resolveSelection, toggleOption, type CartLine, type ModifierGroupView, type SheetSelection } from "../../web/src/features/jual/cart";

export { addLine, changeQty, cartTotals, defaultSelection, formatRupiah, optionLabel, resolveSelection, toggleOption };
export type { CartLine, ModifierGroupView, PayMethod, SheetSelection };

/** Menu contoh Kedai Pelita (harga sama dengan data demo di apps/api/src/demoData.ts). */
export interface DemoProduct {
  id: string;
  name: string;
  price: number;
  tint: string;
  ink: string;
  /** Minuman punya pilihan Ukuran, Gula, Tambahan (sama dengan data demo API). */
  mods: boolean;
}

export const PRODUCTS: DemoProduct[] = [
  { id: "kopi-susu", mods: true, name: "Kopi Susu", price: 22000, tint: "#F1E6D6", ink: "#6B4A22" },
  { id: "americano", mods: true, name: "Americano", price: 18000, tint: "#E8E4DE", ink: "#3D3A35" },
  { id: "latte", mods: true, name: "Latte", price: 26000, tint: "#F4EBDD", ink: "#7A5A33" },
  { id: "matcha", mods: true, name: "Matcha Latte", price: 28000, tint: "#DCEFE8", ink: "#0B5B42" },
  { id: "croissant", mods: false, name: "Croissant", price: 20000, tint: "#FBEBD0", ink: "#7A4300" },
  { id: "nasi-goreng", mods: false, name: "Nasi Goreng", price: 28000, tint: "#F6E0DA", ink: "#8A3A22" },
];

/** Grup modifier sama dengan data demo API (apps/api/src/provisioning/index.ts). */
export const MODIFIER_GROUPS: ModifierGroupView[] = [
  { id: "ukuran", name: "Ukuran", selection: "single", required: true, options: [{ id: "reguler", name: "Reguler", priceDelta: 0, isDefault: true }, { id: "besar", name: "Besar", priceDelta: 4000, isDefault: false }] },
  { id: "gula", name: "Gula", selection: "single", required: true, options: [{ id: "normal", name: "Normal", priceDelta: 0, isDefault: true }, { id: "kurang", name: "Kurang", priceDelta: 0, isDefault: false }, { id: "tanpa", name: "Tanpa", priceDelta: 0, isDefault: false }] },
  { id: "tambahan", name: "Tambahan", selection: "multi", required: false, options: [{ id: "shot", name: "Shot tambahan", priceDelta: 5000, isDefault: false }, { id: "oat", name: "Susu oat", priceDelta: 6000, isDefault: false }] },
];

export const METHOD_LABEL: Record<PayMethod, string> = { tunai: "Tunai", qris: "QRIS", debit: "Debit", transfer: "Transfer" };
export const METHODS: PayMethod[] = ["tunai", "qris", "debit", "transfer"];

export const COLS_58 = 32;
export const COLS_80 = 48;

/** Kiri dan kanan dalam satu baris selebar `cols` kolom huruf. */
export const twoCol = (l: string, r: string, cols: number) => (l.length + r.length + 1 <= cols ? l + r.padStart(cols - l.length) : `${l}\n${r.padStart(cols)}`);

export interface ReceiptInput {
  shop: string;
  number: number;
  time: string;
  cashier: string;
  lines: { name: string; detail?: string; qty: number; unit: number }[];
  discountPercent: number;
  method: PayMethod;
  cols: number;
}

/** Susunan struk sama dengan struk aplikasi: usaha di tengah, garis putus, item, TOTAL, Bayar, penutup. */
export function receiptRows(r: ReceiptInput): { text: string; align?: "center"; bold?: boolean }[] {
  const rule = "-".repeat(r.cols);
  const t = cartTotals(r.lines.map((l) => ({ unitPrice: l.unit, qty: l.qty })), r.discountPercent);
  const center = (s: string) => ({ text: s.padStart(Math.floor((r.cols + s.length) / 2)).padEnd(r.cols), bold: false });
  const out: { text: string; align?: "center"; bold?: boolean }[] = [
    { ...center(r.shop.toUpperCase()), bold: true },
    { text: rule },
    { text: twoCol(`#${String(r.number).padStart(4, "0")}`, r.time, r.cols) },
    { text: `Kasir: ${r.cashier}` },
    { text: rule },
  ];
  for (const l of r.lines) {
    out.push({ text: l.name });
    if (l.detail) out.push({ text: `  ${l.detail}`.slice(0, r.cols) });
    out.push({ text: twoCol(`${l.qty} x ${formatRupiah(l.unit)}`, formatRupiah(l.unit * l.qty), r.cols) });
  }
  out.push({ text: rule });
  if (t.discount > 0) {
    out.push({ text: twoCol("Subtotal", formatRupiah(t.subtotal), r.cols) });
    out.push({ text: twoCol(`Diskon ${r.discountPercent}%`, `-${formatRupiah(t.discount)}`, r.cols) });
  }
  out.push({ text: twoCol("TOTAL", formatRupiah(t.total), r.cols), bold: true });
  out.push({ text: twoCol("Bayar", METHOD_LABEL[r.method].toUpperCase(), r.cols) });
  out.push({ text: rule });
  out.push(center("Terima kasih"));
  return out;
}
