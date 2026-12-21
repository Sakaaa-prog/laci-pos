import { useId, useState, type ReactNode } from "react";
import { cashDiff } from "@laci/shared";
import { BASE_OMZET, useDemo } from "./store";
import { COLS_58, COLS_80, defaultSelection, formatRupiah, METHOD_LABEL, METHODS, MODIFIER_GROUPS, optionLabel, PRODUCTS, receiptRows, resolveSelection, toggleOption, type DemoProduct, type SheetSelection } from "./demo";

const clock = () => new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false }).replace(".", ":");

export function Receipt({ rows, size = 12 }: { rows: { text: string; bold?: boolean }[]; size?: number }) {
  return (
    <pre className="m-0 font-mono leading-[1.55] text-ink" style={{ fontSize: size }} aria-label="Pratinjau struk">
      {rows.map((r, i) => (
        <div key={i} className={`whitespace-pre ${r.bold ? "font-bold" : ""}`}>{r.text || " "}</div>
      ))}
    </pre>
  );
}

export function PaperSheet({ children }: { children: ReactNode }) {
  return <div className="paper-edge mx-auto w-fit max-w-full overflow-x-auto bg-white px-4 pt-4 pb-6 shadow-[0_10px_24px_-14px_rgba(20,28,25,.45)]">{children}</div>;
}

/** Struk dari keranjang; bila kosong memakai contoh agar selalu ada yang bisa dilihat. */
export function useReceipt(cols: number) {
  const d = useDemo();
  const sample = d.cart.length === 0;
  const lines = sample
    ? [{ name: "Kopi Susu", detail: "Besar · gula kurang", qty: 2, unit: 26000 }, { name: "Croissant", qty: 1, unit: 20000 }]
    : d.cart.map((l) => ({ name: l.name, detail: l.detail, qty: l.qty, unit: l.unit }));
  const rows = receiptRows({ shop: "Kedai Pelita", number: d.number, time: clock(), cashier: "Dimas", lines, discountPercent: sample ? 0 : d.discountPercent, method: d.method, cols });
  return { rows, sample };
}

export function PaperToggle() {
  const d = useDemo();
  return (
    <div role="group" aria-label="Ukuran kertas struk" className="inline-flex rounded-full border border-rule bg-white p-0.5">
      {([58, 80] as const).map((w) => (
        <button key={w} aria-pressed={d.paper === w} onClick={() => d.setPaper(w)} className={`t h-8 rounded-full px-3.5 text-[12px] font-semibold ${d.paper === w ? "bg-accent text-white" : "text-muted hover:text-ink"}`}>
          {w} mm
        </button>
      ))}
    </div>
  );
}

/* ---------- Jual ---------- */

function ModifierSheet({ product, onClose }: { product: DemoProduct; onClose: () => void }) {
  const d = useDemo();
  const [sel, setSel] = useState<SheetSelection>(() => defaultSelection(MODIFIER_GROUPS));
  const r = resolveSelection(product.price, MODIFIER_GROUPS, sel);
  return (
    <div className="feed absolute inset-0 z-10 flex items-end bg-[#141C19]/40" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Pilihan ${product.name}`} className="max-h-full w-full overflow-auto rounded-t-2xl bg-white p-4 shadow-2xl">
        <div className="mb-2 flex items-baseline justify-between">
          <div className="text-base font-bold">{product.name}</div>
          <button onClick={onClose} className="t h-8 rounded-full border border-[#C3CBC6] px-3 text-[12px] font-semibold hover:bg-[#F2F5F3]">Batal</button>
        </div>
        {MODIFIER_GROUPS.map((g) => (
          <div key={g.id} className="mb-2">
            <div className="mb-1 text-[12px] font-semibold text-muted">{g.name}{g.selection === "multi" ? " (boleh lebih dari satu)" : ""}</div>
            <div className="flex flex-wrap gap-1.5">
              {g.options.map((o) => {
                const on = (sel[g.id] ?? []).includes(o.id);
                return (
                  <button key={o.id} aria-pressed={on} onClick={() => setSel((s) => toggleOption(MODIFIER_GROUPS, s, g.id, o.id))} className={`t h-9 rounded-full border px-3 text-[13px] font-semibold ${on ? "border-accent bg-accent-soft text-accent-ink" : "border-[#C3CBC6] bg-white hover:bg-[#F2F5F3]"}`}>
                    {optionLabel(o)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <button onClick={() => { d.add({ productId: product.id, name: product.name, detail: r.detail, unit: r.unit, modifiers: r.modifiers }); onClose(); }} className="t press mt-1 h-11 w-full rounded-full bg-accent text-sm font-bold text-white hover:bg-accent-ink">
          Tambah ke pesanan · <span className="num font-mono">{formatRupiah(r.unit)}</span>
        </button>
      </div>
    </div>
  );
}

export function JualScreen() {
  const d = useDemo();
  const id = useId();
  const [sheet, setSheet] = useState<DemoProduct | null>(null);
  const count = d.cart.reduce((a, l) => a + l.qty, 0);
  const qtyOf = (pid: string) => d.cart.filter((l) => l.productId === pid).reduce((a, l) => a + l.qty, 0);
  const tap = (p: DemoProduct) => (p.mods ? setSheet(p) : d.add({ productId: p.id, name: p.name, detail: "", unit: p.price, modifiers: [] }));

  return (
    <div className="@container relative flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="grid min-h-0 flex-1 grid-cols-1 @[540px]:grid-cols-[1fr_272px]">
        <section className="min-h-0 overflow-auto bg-[#EEF0EE] p-3.5">
          <div className="mb-2.5 text-[12px] font-semibold text-muted">Ketuk menu. Minuman membuka pilihan ukuran, gula, dan tambahan.</div>
          <div className="grid grid-cols-2 gap-2 @[860px]:grid-cols-3">
            {PRODUCTS.map((p) => {
              const n = qtyOf(p.id);
              return (
                <button key={p.id} onClick={() => tap(p)} className={`tile t press relative flex h-[84px] flex-col overflow-hidden rounded-xl border bg-white text-left ${n ? "border-accent" : "border-[#D5DBD7]"}`}>
                  <span className="h-5 flex-none" style={{ background: p.tint }} />
                  <span className="flex flex-1 flex-col justify-between px-2.5 py-1.5">
                    <span className="text-[13px] leading-tight font-semibold" style={{ paddingRight: n ? 26 : 0 }}>{p.name}</span>
                    <span className="num font-mono text-[12px]">{formatRupiah(p.price)}</span>
                  </span>
                  {n > 0 && <span className="num feed absolute top-1 right-1.5 flex h-5 min-w-5 items-center justify-center rounded-xl bg-accent px-1 text-[12px] font-bold text-white">×{n}</span>}
                </button>
              );
            })}
          </div>
        </section>

        <aside className="flex min-h-0 flex-col border-t border-[#D5DBD7] bg-white @[540px]:border-t-0 @[540px]:border-l">
          <div className="flex items-center justify-between border-b border-[#E3E8E5] px-3.5 py-2">
            <div className="text-[15px] font-bold">Pesanan <span className="num text-[12px] font-medium text-muted">{count ? `· ${count} item` : ""}</span></div>
            <button onClick={d.clear} disabled={!d.cart.length} className="t h-8 rounded-full border border-[#C3CBC6] px-2.5 text-[12px] font-semibold hover:bg-[#F2F5F3]">Kosongkan</button>
          </div>
          <div className="min-h-[90px] flex-1 overflow-auto px-3.5">
            {d.cart.length === 0 && <div className="py-6 text-center text-[13px] text-muted">{d.note || "Belum ada pesanan."}</div>}
            {d.cart.map((l) => (
              <div key={l.key} className="feed flex items-center gap-2 border-b border-[#EEF0EE] py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{l.name}</div>
                  {l.detail && <div className="truncate text-[11px] text-muted">{l.detail}</div>}
                  <div className="num font-mono text-[12px]">{formatRupiah(l.unit * l.qty)}</div>
                </div>
                <div className="flex items-center">
                  <button aria-label={`Kurangi ${l.name}`} onClick={() => d.change(l.key, -1)} className="t h-8 w-8 rounded-l-[10px] border border-[#C3CBC6] hover:bg-[#F2F5F3]">−</button>
                  <div className="num flex h-8 w-7 items-center justify-center border-y border-[#C3CBC6] text-[13px] font-bold">{l.qty}</div>
                  <button aria-label={`Tambah ${l.name}`} onClick={() => d.change(l.key, 1)} className="t h-8 w-8 rounded-r-[10px] border border-[#C3CBC6] hover:bg-[#F2F5F3]">+</button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-1.5 border-t border-[#E3E8E5] px-3.5 pt-2.5 pb-3">
            <div className="flex items-center justify-between">
              <label htmlFor={id} className="text-[13px] font-semibold">Diskon</label>
              <div className="flex items-center gap-1">
                <input id={id} inputMode="numeric" value={d.disc} onChange={(e) => d.setDisc(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="0" className="num box-border h-8 w-14 rounded-[10px] border border-[#C3CBC6] bg-white px-2 text-right font-mono text-[13px]" />
                <span className="text-[13px] font-semibold text-muted">%</span>
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-[13px] font-semibold">Total</span>
              <span className="num font-mono text-lg font-bold">{formatRupiah(d.totals.total)}</span>
            </div>
            <div role="group" aria-label="Metode bayar" className="grid grid-cols-4 gap-1">
              {METHODS.map((m) => (
                <button key={m} aria-pressed={d.method === m} onClick={() => d.setMethod(m)} className={`t h-8 rounded-full border text-[11.5px] font-semibold ${d.method === m ? "border-accent bg-accent-soft text-accent-ink" : "border-[#C3CBC6] bg-white hover:bg-[#F2F5F3]"}`}>{METHOD_LABEL[m]}</button>
              ))}
            </div>
            <button onClick={d.pay} disabled={!d.cart.length} className="t press h-10 rounded-full bg-accent text-sm font-bold text-white hover:bg-accent-ink">Bayar <span className="num font-mono">{formatRupiah(d.totals.total)}</span></button>
            {d.cart.length > 0 && d.note && <div className="text-[11px] text-muted">{d.note}</div>}
          </div>
        </aside>
      </div>
      {sheet && <ModifierSheet product={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}

/* ---------- Struk ---------- */

export function StrukScreen() {
  const d = useDemo();
  const { rows, sample } = useReceipt(d.paper === 58 ? COLS_58 : COLS_80);
  return (
    <div className="min-h-0 flex-1 overflow-auto bg-[#EEF0EE] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <PaperToggle />
        <span className="text-[11px] text-muted">{sample ? "Contoh. Isi pesanan di Kasir Jual untuk struk Anda." : "Dari pesanan Anda."}</span>
      </div>
      <PaperSheet><Receipt rows={rows} size={d.paper === 58 ? 11.5 : 10} /></PaperSheet>
    </div>
  );
}

/* ---------- Ringkasan pemilik ---------- */

const WEEK: [string, number][] = [["Sen", 1_420_000], ["Sel", 1_180_000], ["Rab", 1_310_000], ["Kam", 1_560_000], ["Jum", 1_890_000], ["Sab", 2_340_000], ["Min", 2_010_000]];
const MONTHS: [string, number][] = [["Jan", 31.2], ["Feb", 28.4], ["Mar", 33.9], ["Apr", 35.1], ["Mei", 38.6], ["Jun", 36.0], ["Jul", 39.8], ["Agu", 41.2], ["Sep", 40.5], ["Okt", 43.7], ["Nov", 45.1], ["Des", 28.9]];

export function OwnerSummary({ phone = false }: { phone?: boolean }) {
  const d = useDemo();
  const [range, setRange] = useState<"minggu" | "bulan">("minggu");
  const [pick, setPick] = useState<number | null>(null);
  const data = range === "minggu" ? WEEK.map(([n, v]) => [n, v] as [string, number]) : MONTHS.map(([n, v]) => [n, v] as [string, number]);
  const max = Math.max(...data.map((x) => x[1]));
  const last = data.length - 1;
  const sel = pick !== null && pick <= last ? pick : last;
  const label = range === "minggu" ? formatRupiah(data[sel]![1]) : `Rp${data[sel]![1].toFixed(1).replace(".", ",")} jt`;
  return (
    <div className={`min-h-0 flex-1 overflow-auto bg-[#EEF0EE] ${phone ? "p-3" : "p-4"}`}>
      <div className="mb-2.5 flex items-center justify-between">
        <div className="text-[15px] font-bold">Ringkasan bisnis</div>
        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-accent-ink">{d.offline ? "Offline" : "Online"}</span>
      </div>
      <div className={`grid gap-2.5 ${phone ? "" : "sm:grid-cols-[1.3fr_1fr]"}`}>
        <div className="rounded-xl bg-[#1B2421] p-3.5 text-white">
          <div className="text-[11px] font-semibold tracking-[0.08em] text-[#C9D3CE] uppercase">Omzet hari ini · contoh</div>
          <div className="num mt-1 font-mono text-[26px] font-bold">{formatRupiah(d.omzet)}</div>
          <div className="mt-0.5 text-[12px] text-[#C9D3CE]">{d.sold > 0 ? `+${formatRupiah(d.omzet - BASE_OMZET)} dari pratinjau ini` : "Bayar di Kasir Jual dan angka ini ikut naik."}</div>
        </div>
        <div className="rounded-xl border border-[#D5DBD7] bg-white p-3">
          <div className="text-[12px] font-semibold text-muted">Pembatalan menunggu persetujuan</div>
          {d.voidStep === 1 ? (
            <div className="feed mt-1.5">
              <div className="text-[12px]"><span className="font-mono">#0038 · Rp48.000</span> · Dimas</div>
              <div className="mt-2 flex gap-1.5">
                <button onClick={() => d.setVoidStep(2)} className="t h-8 flex-1 rounded-full bg-accent text-[12px] font-bold text-white hover:bg-accent-ink">Setujui</button>
                <button onClick={() => d.setVoidStep(0)} className="t h-8 flex-1 rounded-full border border-[#C3CBC6] text-[12px] font-semibold hover:bg-[#F2F5F3]">Tolak</button>
              </div>
            </div>
          ) : (
            <div className="mt-1.5 text-[13px] text-muted">{d.voidStep === 2 ? "Nota #0038 sudah dibatalkan." : "Tidak ada. Coba ajukan di langkah 2."}</div>
          )}
        </div>
      </div>
      <div className="mt-2.5 rounded-xl border border-[#D5DBD7] bg-white p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div role="group" aria-label="Rentang" className="inline-flex rounded-full bg-[#F2F5F3] p-0.5">
            {(["minggu", "bulan"] as const).map((r) => (
              <button key={r} aria-pressed={range === r} onClick={() => { setRange(r); setPick(null); }} className={`t h-7 rounded-full px-3 text-[12px] font-semibold ${range === r ? "bg-white shadow-sm" : "text-muted"}`}>{r === "minggu" ? "7 hari" : "Bulanan"}</button>
            ))}
          </div>
          <span className="num font-mono text-[13px] font-bold">{data[sel]![0]} · {label}</span>
        </div>
        <div className="flex h-24 items-end gap-1" role="group" aria-label="Grafik omzet">
          {data.map(([n, v], k) => (
            <button key={n} onClick={() => setPick(k)} aria-label={`${n}`} className="group flex h-full flex-1 flex-col justify-end gap-1">
              <span className={`t block w-full rounded-t ${sel === k ? "bg-accent" : "bg-[#5F8F7E]/70 group-hover:bg-[#5F8F7E]"}`} style={{ height: `${Math.max(4, (v / max) * 100)}%` }} />
              <span className="text-center text-[10px] text-muted">{n}</span>
            </button>
          ))}
        </div>
        <div className="mt-1.5 text-[11px] text-muted">Data contoh, bukan data pelanggan.</div>
      </div>
    </div>
  );
}

/* ---------- Shift, kas, void ---------- */

export function ShiftVoidScreen() {
  const d = useDemo();
  const id = useId();
  const counted = parseInt(d.counted || "0", 10);
  const diff = cashDiff(counted, d.expectedCash);
  const log = [
    "Shift dibuka · Dimas · modal Rp500.000",
    "Penjualan #0038 Rp48.000 · QRIS",
    ...(d.voidStep >= 1 ? ["Dimas mengajukan pembatalan #0038 dengan PIN"] : []),
    ...(d.voidStep >= 2 ? ["Pemilik menyetujui pembatalan #0038 dengan PIN"] : []),
    ...(d.closed ? [`Shift ditutup · ${diff.text}`] : []),
  ];
  return (
    <div className="grid min-h-0 flex-1 gap-3 overflow-auto bg-[#EEF0EE] p-4 md:grid-cols-2">
      <section className="rounded-xl border border-[#D5DBD7] bg-white p-4">
        <div className="mb-3 text-[15px] font-bold">Kas laci</div>
        <div className="flex justify-between text-[13px]"><span className="text-muted">Seharusnya</span><span className="num font-mono">{formatRupiah(d.expectedCash)}</span></div>
        <label htmlFor={id} className="mt-3 mb-1 block text-[13px] font-semibold">Uang di laci</label>
        <input id={id} inputMode="numeric" disabled={d.closed} value={d.counted} onChange={(e) => d.setCounted(e.target.value.replace(/\D/g, "").slice(0, 9))} className="num box-border h-10 w-full rounded-[10px] border border-[#C3CBC6] bg-white px-3 text-right font-mono text-[15px]" />
        <div className={`mt-2.5 rounded-[10px] px-3 py-2 text-[13px] font-semibold ${diff.kind === "ok" ? "bg-accent-soft text-accent-ink" : diff.kind === "short" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn"}`}>{diff.text}</div>
        <button onClick={() => d.setClosed(!d.closed)} className="t press mt-3 h-10 w-full rounded-full border border-[#C3CBC6] text-[13px] font-semibold hover:bg-[#F2F5F3]">{d.closed ? "Buka kembali contoh" : "Tutup shift"}</button>
      </section>
      <section className="flex flex-col rounded-xl border border-[#D5DBD7] bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-[15px] font-bold">Pembatalan nota dan catatan</div>
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${d.voidStep === 2 ? "bg-danger-soft text-danger" : d.voidStep === 1 ? "bg-warn-soft text-warn" : "bg-accent-soft text-accent-ink"}`}>{d.voidStep === 2 ? "DIBATALKAN" : d.voidStep === 1 ? "MENUNGGU" : "NORMAL"}</span>
        </div>
        <ul className="m-0 mb-3 list-none space-y-1.5 p-0">
          {log.map((l, i) => (
            <li key={l} className="feed flex gap-2 text-[12.5px] leading-snug"><span className="num text-muted">{String(i + 1).padStart(2, "0")}</span><span>{l}</span></li>
          ))}
        </ul>
        <div className="mt-auto flex flex-wrap items-center gap-2">
          {d.voidStep === 0 && <button onClick={() => d.setVoidStep(1)} className="t press h-10 rounded-full border border-danger px-4 text-[13px] font-semibold text-danger hover:bg-danger-soft">Ajukan pembatalan dengan PIN</button>}
          {d.voidStep === 1 && <button onClick={() => d.setVoidStep(2)} className="t press h-10 rounded-full bg-accent px-4 text-[13px] font-semibold text-white hover:bg-accent-ink">Setujui sebagai pemilik</button>}
          {d.voidStep === 2 && <button onClick={d.resetShift} className="t press h-10 rounded-full border border-[#C3CBC6] px-4 text-[13px] font-semibold hover:bg-[#F2F5F3]">Ulangi contoh</button>}
          <span className="text-[11.5px] text-muted">Nota tidak pernah dihapus. Semua tercatat.</span>
        </div>
      </section>
    </div>
  );
}
