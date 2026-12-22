import { useRef, useState, type KeyboardEvent } from "react";
import { PhoneFrame, TabletFrame } from "./Frames";
import { COLS_58, COLS_80 } from "./demo";
import { JualScreen, OwnerSummary, PaperSheet, Receipt, useReceipt } from "./screens";
import { useDemo } from "./store";

type Device = "tablet" | "hp";

/** Penggeser segmen kaca cair: satu indikator meluncur di belakang opsi aktif. */
function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const [pulse, setPulse] = useState(false);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const n = options.length;
  const pick = (i: number, focus = false) => {
    const o = options[(i + n) % n]!;
    if (o.value !== value) {
      onChange(o.value);
      setPulse(true);
      window.setTimeout(() => setPulse(false), 380);
    }
    if (focus) refs.current[(i + n) % n]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? idx + 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? idx - 1 : null;
    if (next === null) return;
    e.preventDefault();
    pick(next, true);
  };
  return (
    <div role="radiogroup" aria-label={label} className="glass-track relative grid w-full max-w-[420px] rounded-full p-1 sm:inline-grid sm:w-auto" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
      <span aria-hidden className={`glass-thumb ${pulse ? "glass-pulse" : ""}`} style={{ width: `calc((100% - 8px) / ${n})`, transform: `translateX(${idx * 100}%)` }} />
      {options.map((o, i) => {
        const on = i === idx;
        return (
          <button key={String(o.value)} ref={(el) => { refs.current[i] = el; }} role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => pick(i)} onKeyDown={onKey} className={`glass-opt relative z-10 flex h-10 items-center justify-center gap-2 rounded-full px-3 text-[13px] font-semibold whitespace-nowrap sm:px-5 sm:text-[14px] ${on ? "text-[#F7F6F2]" : "text-[#9CA8A3] hover:text-[#F7F6F2]"}`}>
            <span className={`glass-dot h-2 w-2 flex-none rounded-full ${on ? "bg-emerald-hi shadow-[0_0_8px_rgba(16,185,129,.8)]" : "bg-[#64748B]"}`} />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Configurator() {
  const d = useDemo();
  const [device, setDevice] = useState<Device>("tablet");
  const cols = d.paper === 58 ? COLS_58 : COLS_80;
  const { rows } = useReceipt(cols);
  const label = "mb-2 text-[11px] font-semibold tracking-[0.08em] text-cream/60 uppercase";
  return (
    <section id="konfigurasi" className="bg-forest text-cream">
      <div className="mx-auto max-w-[1280px] px-5 py-20 sm:px-8">
        <div className="mb-8 max-w-[640px]">
          <div className="mb-2 text-xs font-semibold tracking-[0.08em] text-emerald-hi uppercase">Struk dan perangkat</div>
          <h2 className="m-0 text-3xl font-extrabold tracking-[-0.03em] sm:text-5xl">Pilih kertas struk dan perangkat Anda.</h2>
        </div>
        <div className="mb-6 flex flex-col gap-5 md:flex-row md:flex-wrap md:gap-x-12">
          <div>
            <div className={label}>Ukuran kertas struk</div>
            <Segmented label="Ukuran kertas struk" value={d.paper} onChange={d.setPaper} options={[{ value: 58, label: "58 mm Thermal" }, { value: 80, label: "80 mm Thermal" }]} />
          </div>
          <div>
            <div className={label}>Perangkat</div>
            <Segmented<Device> label="Perangkat" value={device} onChange={setDevice} options={[{ value: "tablet", label: "Tablet Kasir (Lanskap)" }, { value: "hp", label: "HP Pemilik (Potret)" }]} />
          </div>
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_auto]">
          <div className="min-w-0 rounded-2xl bg-[#0D1814] p-4 ring-1 ring-white/10 sm:p-6">
            {device === "tablet" ? (
              <TabletFrame><JualScreen /></TabletFrame>
            ) : (
              <PhoneFrame><OwnerSummary phone /></PhoneFrame>
            )}
          </div>
          <div className="mx-auto w-full max-w-[420px] rounded-2xl bg-[#0D1814] p-5 ring-1 ring-white/10 lg:w-[380px]">
            <div className="mb-3 flex items-baseline justify-between text-[11px] font-semibold tracking-[0.08em] text-cream/60 uppercase">
              <span>Struk {d.paper} mm</span>
              <span>{cols} kolom huruf</span>
            </div>
            <PaperSheet><Receipt rows={rows} size={d.paper === 58 ? 11.5 : 9.6} /></PaperSheet>
          </div>
        </div>
        <p className="mt-6 mb-0 max-w-[70ch] text-[15px] text-cream/75">
          Kasir dipakai di tablet. HP dipakai pemilik untuk memantau penjualan dan menyetujui pembatalan nota. Struk dicetak lewat printer Bluetooth, atau lewat jendela cetak di tablet bila printer belum tersambung.
        </p>
      </div>
    </section>
  );
}
