/** Hitung subtotal, diskon, dan total seperti di desain: diskon persen dibulatkan ke rupiah terdekat. */
export function cartTotals(lines: { unitPrice: number; qty: number }[], discountPercent: number) {
  const subtotal = lines.reduce((a, l) => a + l.unitPrice * l.qty, 0);
  const discount = Math.round((subtotal * discountPercent) / 100);
  return { subtotal, discount, total: subtotal - discount };
}

/** Saran uang diterima: uang pas, lalu pembulatan ke atas 10rb, 50rb, 100rb (maksimal 4, tanpa duplikat). */
export function cashSuggestions(total: number): number[] {
  const out = [total];
  for (const step of [10_000, 50_000, 100_000]) {
    const v = Math.ceil(total / step) * step;
    if (v >= total && !out.includes(v)) out.push(v);
  }
  return out.slice(0, 4);
}

/** Isi kolom diskon: hanya angka, 0 sampai 100; selain itu dianggap 0. */
export function parseDiscountPercent(raw: string): number {
  const n = parseInt(raw.replace(/\D/g, ""), 10);
  return Number.isFinite(n) ? Math.min(100, n) : 0;
}
