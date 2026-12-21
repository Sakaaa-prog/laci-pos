import { Compare } from "./Compare";
import { Configurator } from "./Configurator";
import { Hero, pillPrimary } from "./Hero";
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
        <a href="#spesifikasi" className="t hidden text-muted hover:text-ink md:inline">Spesifikasi</a>
        <span className="flex h-8 items-center gap-2 rounded-full border border-rule bg-white px-3 text-[12px]">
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

const SPECS: [string, string][] = [
  ["Perangkat", "Tablet untuk kasir. Pemilik memantau dari HP."],
  ["Tanpa internet", "Pesanan tetap bisa dicatat, dibayar, dan dicetak. Datanya terkirim sendiri saat internet kembali."],
  ["Pembayaran", "Tunai, QRIS, debit, dan transfer"],
  ["Struk", "Kertas 58 mm atau 80 mm, lewat printer Bluetooth"],
  ["Untuk pemilik", "Ringkasan penjualan, kelola menu dan karyawan, catatan perubahan, dan pemberitahuan di HP"],
  ["Belum ada", "Stok barang, data pelanggan, dan catatan utang"],
];

export function App() {
  return (
    <DemoProvider>
      <Nav />
      <main>
        <Hero />
        <Steps />
        <Compare />
        <Configurator />
        <section id="spesifikasi" className="mx-auto max-w-[1280px] scroll-mt-4 px-5 pb-16 sm:px-8">
          <div className="grid gap-8 border-t border-rule pt-10 md:grid-cols-[1fr_2fr]">
            <div>
              <div className="eyebrow mb-2">Spesifikasi</div>
              <h2 className="m-0 text-3xl font-extrabold tracking-[-0.03em]">Apa adanya.</h2>
              <p className="mt-4 mb-0 max-w-[34ch] text-[15px] text-muted">
                Versi pratinjau aplikasi kasir Laci POS — dirancang khusus untuk tablet kasir kedai kopi, rumah makan, dan toko ritel.
              </p>
              <a href="#demo" className={`${pillPrimary} mt-6`}>Coba Demo <span aria-hidden>↘</span></a>
            </div>
            <dl className="m-0 divide-y divide-rule border-y border-rule">
              {SPECS.map(([k, v]) => (
                <div key={k} className="grid gap-1 py-3.5 sm:grid-cols-[150px_1fr]">
                  <dt className="text-[12px] font-semibold tracking-[0.08em] text-muted uppercase">{k}</dt>
                  <dd className="m-0 text-[15px]">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>
      <footer className="border-t border-rule">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 px-5 py-6 text-[13px] text-muted sm:px-8">
          <span>Laci POS · kasir untuk UMKM Indonesia</span>
          <span>Versi pratinjau · 2026</span>
        </div>
      </footer>
    </DemoProvider>
  );
}
