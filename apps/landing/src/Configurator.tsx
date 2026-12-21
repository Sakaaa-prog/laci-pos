import { useState } from "react";
import { PhoneFrame, TabletFrame } from "./Frames";
import { COLS_58, COLS_80 } from "./demo";
import { JualScreen, OwnerSummary, PaperSheet, Receipt, useReceipt } from "./screens";
import { useDemo } from "./store";

type Device = "tablet" | "hp";

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button aria-pressed={on} onClick={onClick} className={`t flex h-10 items-center gap-2 rounded-full border px-4 text-[14px] font-semibold ${on ? "border-emerald-hi bg-emerald-hi/15 text-cream" : "border-white/15 bg-white/5 text-cream/65 hover:text-cream"}`}>
      <span className={`t h-2 w-2 rounded-full ${on ? "bg-emerald-hi" : "bg-white/30"}`} />
      {children}
    </button>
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
        <div className="mb-6 flex flex-col gap-5 md:flex-row md:gap-12">
          <div>
            <div className={label}>Ukuran kertas struk</div>
            <div className="flex flex-wrap gap-2">
              <Pill on={d.paper === 58} onClick={() => d.setPaper(58)}>58 mm Thermal</Pill>
              <Pill on={d.paper === 80} onClick={() => d.setPaper(80)}>80 mm Thermal</Pill>
            </div>
          </div>
          <div>
            <div className={label}>Perangkat</div>
            <div className="flex flex-wrap gap-2">
              <Pill on={device === "tablet"} onClick={() => setDevice("tablet")}>Tablet Kasir (Lanskap)</Pill>
              <Pill on={device === "hp"} onClick={() => setDevice("hp")}>HP Pemilik (Potret)</Pill>
            </div>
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
