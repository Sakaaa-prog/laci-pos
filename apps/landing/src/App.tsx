import { Compare } from "./Compare";
import { Configurator } from "./Configurator";
import { Hero, pillGhost, pillPrimary } from "./Hero";
import { Steps } from "./Steps";
import { DemoProvider, useDemo } from "./store";

function Nav() {
  const d = useDemo();
  return (
    <header className="relative z-20 mx-auto flex h-[72px] max-w-[1280px] items-center justify-between px-5 sm:px-8">
      <a href="#atas" className="flex items-center gap-2.5 text-[17px] font-extrabold tracking-tight">
        <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden>
          <path d="M7 3v16h12" stroke="#0B6E4F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Laci POS
      </a>
      <nav aria-label="Utama" className="flex items-center gap-3 text-sm font-semibold sm:gap-6">
        <a href="#fitur" className="t hidden text-muted hover:text-ink md:inline">Fitur</a>
        <a href="#cara" className="t hidden text-muted hover:text-ink md:inline">Cara Kerja</a>
        <a href="#kontak" className="t hidden text-muted hover:text-ink md:inline">Kontak</a>
        <span className="flex h-8 items-center gap-2 rounded-full glass-cap px-3 text-[12px]">
          <span className="h-2 w-2 rounded-full bg-accent" />
          Versi pratinjau
        </span>
        <a href="#demo" aria-label={`Struk demo: ${d.sold}`} className="t relative grid h-9 w-9 place-items-center rounded-full border border-rule bg-white hover:border-ink">
          <svg width="16" height="18" viewBox="0 0 16 18" fill="none" aria-hidden>
            <path d="M2 1.5h12v15l-2-1.2-2 1.2-2-1.2-2 1.2-2-1.2-2 1.2z" stroke="#141C19" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M5 6h6M5 9h6" stroke="#141C19" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          {d.sold > 0 && <span key={d.sold} className="num feed absolute -top-1 -right-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 font-mono text-[10px] font-bold text-white">{d.sold}</span>}
        </a>
      </nav>
    </header>
  );
}

const WA_NUMBER = (import.meta.env.VITE_WHATSAPP_NUMBER as string | undefined)?.replace(/\D/g, "") || "628XXXXXXXXXX";
const WA_TEXT = encodeURIComponent("Halo Saka, saya tertarik coba aplikasi kasir Laci POS.");
const WA_HREF = `https://wa.me/${WA_NUMBER}?text=${WA_TEXT}`;

function Closing() {
  return (
    <section id="kontak" className="relative scroll-mt-4 overflow-hidden">
      <div aria-hidden className="dot-grid absolute inset-0 -z-10 opacity-70" />
      <div aria-hidden className="orb -z-10 top-[12%] left-[16%] h-[320px] w-[320px] bg-[#0B6E4F]/[0.18]" />
      <div aria-hidden className="orb -z-10 right-[14%] bottom-[10%] h-[300px] w-[300px] bg-[#10B981]/[0.14]" />
      <div aria-hidden className="orb -z-10 top-[38%] left-[46%] h-[220px] w-[220px] bg-[#10B981]/[0.14]" />
      <div className="mx-auto max-w-[1280px] px-5 py-20 sm:px-8">
        <div className="relative overflow-hidden rounded-[28px] glass-card px-6 py-12 text-center sm:px-12 sm:py-16">
                    <div className="relative">
            <div className="eyebrow mb-3">Mulai dari sini</div>
            <h2 className="m-0 text-3xl font-extrabold tracking-[-0.03em] text-balance sm:text-5xl">Siap rapikan meja kasir Anda?</h2>
            <p className="mx-auto mt-4 mb-0 max-w-[52ch] text-[17px] text-muted">
              Hubungi kami lewat WhatsApp, lalu coba Laci POS langsung di tablet usaha Anda.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <a href={WA_HREF} target="_blank" rel="noopener noreferrer" className={pillPrimary}>Chat via WhatsApp <span aria-hidden>↗</span></a>
              <a href="#demo" className={pillGhost}>Coba Demo di Atas <span aria-hidden>↑</span></a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function App() {
  return (
    <DemoProvider>
      <Nav />
      <main>
        <Hero />
        <Steps />
        <Compare />
        <Configurator />
        <Closing />
      </main>
      <footer className="border-t border-rule">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 px-5 py-6 text-[13px] text-muted sm:px-8">
          <span>Laci POS · kasir untuk toko, warung, dan kedai UMKM Indonesia</span>
          <span>Versi pratinjau · 2026</span>
        </div>
      </footer>
    </DemoProvider>
  );
}
