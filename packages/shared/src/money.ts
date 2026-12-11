/** Format Rupiah tanpa desimal, sama dengan fungsi `rp` di desain: "Rp22.000", negatif "-Rp15.000". */
export function formatRupiah(n: number): string {
  const abs = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return (n < 0 ? "-" : "") + "Rp" + abs;
}

/** Ringkas untuk grafik: "1,5 jt" atau "22 rb" (fungsi `short` di desain). */
export function shortRupiah(n: number): string {
  return n >= 1_000_000 ? (n / 1_000_000).toFixed(1).replace(".", ",") + " jt" : Math.round(n / 1000) + " rb";
}
