import { useEffect, useRef, useState, type ReactNode } from "react";
import { TabletFrame } from "./Frames";
import { JualScreen, OwnerSummary, ShiftVoidScreen } from "./screens";

const STEPS: { kicker: string; title: string; body: string; panel: () => ReactNode; sub: string }[] = [
  { kicker: "Langkah 1", title: "Catat pesanan dengan cepat", body: "Ketuk menu, pilih ukuran, gula, atau tambahan, lalu terima pembayaran tunai, QRIS, debit, atau transfer. Total langsung terhitung.", sub: "Dimas · Shift berjalan", panel: () => <JualScreen /> },
  { kicker: "Langkah 2", title: "Cek kas laci dan batalkan nota dengan aman", body: "Hitung uang di laci dan selisihnya langsung kelihatan. Nota yang salah tidak dihapus, hanya ditandai batal setelah pemilik menyetujuinya dengan PIN, jadi semuanya tetap tercatat rapi.", sub: "Dimas · Tutup shift", panel: () => <ShiftVoidScreen /> },
  { kicker: "Langkah 3", title: "Pemilik memantau dari HP", body: "Lihat omzet hari ini, pembatalan yang menunggu persetujuan, serta grafik seminggu dan sebulan. Coba bayar di langkah 1, angkanya ikut naik. Angka lainnya hanya contoh.", sub: "Hendra · Pemilik", panel: () => <OwnerSummary /> },
];

/** Bagian tersemat: di layar ≥ 768 px panel berganti mengikuti gulir; di layar sempit tersusun biasa. */
export function Steps() {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const span = r.height - window.innerHeight;
      if (span <= 0) return;
      const p = Math.min(0.999, Math.max(0, -r.top / span));
      setActive(Math.floor(p * STEPS.length));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
  }, []);

  const goto = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: el.offsetTop + (span * (i + 0.5)) / STEPS.length, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <section id="fitur" className="relative isolate scroll-mt-4 py-4">
      <div aria-hidden className="steps-bg absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,transparent,#000_10%,#000_90%,transparent)]" />
      <div className="mx-auto max-w-[1280px] px-5 pb-10 sm:px-8">
        <div className="eyebrow mb-2">Fitur</div>
        <h2 className="m-0 max-w-[18ch] text-3xl font-extrabold tracking-[-0.03em] sm:text-5xl">Yang Anda kerjakan tiap hari di meja kasir.</h2>
      </div>

      {/* Layar sempit: tumpukan biasa */}
      <div className="mx-auto flex max-w-[1280px] flex-col gap-14 px-5 pb-20 md:hidden">
        {STEPS.map((s) => (
          <div key={s.title}>
            <div className="eyebrow mb-1">{s.kicker}</div>
            <h3 className="m-0 text-2xl font-bold tracking-tight">{s.title}</h3>
            <p className="mt-2 mb-4 text-[15px] text-muted">{s.body}</p>
            <TabletFrame subtitle={s.sub}>{s.panel()}</TabletFrame>
          </div>
        ))}
      </div>

      {/* Layar lebar: tersemat */}
      <div ref={ref} className="relative hidden md:block" style={{ height: `${STEPS.length * 90}vh` }}>
        <div className="sticky top-0 flex h-screen items-center">
          <div className="mx-auto grid w-full max-w-[1280px] items-center gap-8 px-8 lg:grid-cols-[360px_1fr] lg:gap-14">
            <div>
            <ol className="m-0 grid list-none grid-cols-3 gap-2 p-0 lg:block lg:space-y-2">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <button onClick={() => goto(i)} aria-current={active === i ? "step" : undefined} className={`t block h-full w-full rounded-2xl border p-3.5 text-left lg:p-5 ${active === i ? "border-rule bg-white card-shadow" : "border-transparent opacity-55 hover:opacity-90"}`}>
                    <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-accent uppercase lg:text-[12px]">
                      <span className={`t h-2 w-2 rounded-full ${active === i ? "bg-accent" : "bg-rule-strong"}`} />
                      {s.kicker}
                    </div>
                    <h3 className="m-0 text-[15px] leading-snug font-bold tracking-tight lg:text-xl">{s.title}</h3>
                    <div className={`t hidden lg:grid ${active === i ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                      <p className="m-0 mt-2 overflow-hidden text-[14.5px] text-muted">{s.body}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ol>
            <p className="mt-3 mb-0 text-[14px] text-muted lg:hidden">{STEPS[active]!.body}</p>
            </div>
            <div className="relative min-w-0">
              {STEPS.map((s, i) => (
                <div key={s.title} aria-hidden={active !== i} className={`t ${i === 0 ? "relative" : "absolute inset-0"} ${active === i ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"}`} style={{ transitionDuration: "320ms" }}>
                  <TabletFrame subtitle={s.sub} tall>{s.panel()}</TabletFrame>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
