import { useState } from "react";
import { Contours } from "./Contours";
import { TabletFrame } from "./Frames";
import { JualScreen, OwnerSummary, StrukScreen } from "./screens";

const MODES = [
  { id: "jual", label: "Kasir Jual" },
  { id: "struk", label: "Struk 58/80 mm" },
  { id: "ringkasan", label: "Ringkasan Pemilik" },
] as const;
type Mode = (typeof MODES)[number]["id"];

export const pillPrimary = "t press inline-flex h-12 items-center gap-2 rounded-full btn-emerald px-7 text-[15px] font-semibold text-white";
export const pillGhost = "t press inline-flex h-12 items-center gap-2 rounded-full btn-glass px-7 text-[15px] font-semibold";

export function Hero() {
  const [mode, setMode] = useState<Mode>("jual");
  return (
    <section id="atas" className="relative isolate overflow-hidden">
      <div className="absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,#000_70%,transparent)]">
        <div className="dot-grid absolute inset-0" />
        <div className="mist absolute inset-0" />
        <Contours />
      </div>
      <div className="mx-auto grid max-w-[1280px] items-center gap-12 px-5 pt-10 pb-20 sm:px-8 lg:grid-cols-2 lg:gap-10 lg:pt-16 lg:pb-28">
        <div>
          <h1 className="m-0 text-[clamp(2.4rem,4.6vw,3.7rem)] leading-[1.06] font-extrabold tracking-[-0.03em] text-balance">
            Meja kasir tetap jalan, meski <span className="whitespace-nowrap">Wi-Fi</span> toko Anda lagi mati.
          </h1>
          <p className="mt-6 mb-0 max-w-[46ch] text-[17px] text-muted">
            Untuk toko, warung, dan kedai. Catat pesanan, hitung kembalian, dan cetak struk tanpa menunggu sinyal stabil. Semua transaksi tersimpan aman di tablet dan otomatis rapi saat internet kembali.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#demo" className={pillPrimary}>Coba Demo <span aria-hidden>↘</span></a>
            <a href="#cara" className={pillGhost}>Cara Kerja <span aria-hidden>↘</span></a>
          </div>
          <ul className="m-0 mt-6 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-[13.5px] font-medium text-[#4B5853]">
            <li><span className="text-accent-ink" aria-hidden>✓</span> Cetak struk tanpa Wi-Fi</li>
            <li><span className="text-accent-ink" aria-hidden>✓</span> Pembatalan terkunci PIN</li>
          </ul>
        </div>

        <div id="demo" className="relative scroll-mt-6">
          <div aria-hidden className="ambient-glow pointer-events-none absolute -inset-x-10 -inset-y-10 -z-10" />
          <TabletFrame glass>
            {mode === "jual" && <JualScreen />}
            {mode === "struk" && <StrukScreen />}
            {mode === "ringkasan" && <OwnerSummary />}
          </TabletFrame>
          <div role="group" aria-label="Pilih tampilan pratinjau" className="relative z-10 mx-auto mt-4 flex w-fit max-w-full flex-wrap justify-center gap-1 rounded-full glass-cap p-1.5">
            {MODES.map((m) => (
              <button key={m.id} aria-pressed={mode === m.id} onClick={() => setMode(m.id)} className={`t flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold ${mode === m.id ? "btn-emerald text-white" : "text-muted hover:text-ink"}`}>
                <span className={`t h-2 w-2 rounded-full ${mode === m.id ? "bg-white" : "bg-rule-strong"}`} />
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

