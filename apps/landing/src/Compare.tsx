import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

const ORDERS = [
  { n: "#0043", item: "2× Kopi Susu", total: "Rp44.000", method: "QRIS" },
  { n: "#0044", item: "1× Croissant", total: "Rp20.000", method: "Tunai" },
  { n: "#0045", item: "1× Latte Besar", total: "Rp30.000", method: "Debit" },
];

function Pane({ online }: { online: boolean }) {
  return (
    <div className={`absolute inset-0 flex flex-col p-5 sm:p-8 ${online ? "bg-white" : "bg-sand"}`}>
      <div className="mb-5">
        <span className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-bold ${online ? "bg-accent-soft text-accent-ink" : "bg-amber-soft text-amber-ink"}`}>
          <span className={`h-2 w-2 rounded-full ${online ? "bg-accent" : "bg-amber"}`} />
          {online ? "Koneksi Kembali" : "Wi-Fi Terputus"}
        </span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {ORDERS.map((o) => (
          <li key={o.n} className={`flex items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3 ${online ? "border-accent/25" : "border-amber/25"}`}>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold"><span className="font-mono text-[13px]">{o.n}</span> · {o.item}</div>
              <div className="text-[13px] text-muted">{o.method} · <span className="font-mono text-[12px]">{o.total}</span></div>
            </div>
            <span className={`flex-none rounded-full px-2.5 py-1 text-[11.5px] font-bold ${online ? "bg-accent-soft text-accent-ink" : "bg-amber-soft text-amber-ink"}`}>{online ? "Tercatat di Laporan" : "Tersimpan di tablet"}</span>
          </li>
        ))}
      </ul>
      <p className="mt-auto mb-0 max-w-[46ch] pt-5 text-[15px] text-muted">
        {online ? "Semua nota yang tercatat saat offline otomatis masuk ke laporan harian pemilik tanpa perlu input ulang." : "Kasir tetap bisa terima pesanan, pilih QRIS atau tunai, dan cetak struk seperti biasa. Tidak ada antrean yang tertahan."}
      </p>
    </div>
  );
}

export function Compare() {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(50);
  const set = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    setPos(Math.min(96, Math.max(4, ((clientX - r.left) / r.width) * 100)));
  };
  const down = (e: PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); set(e.clientX); };
  const move = (e: PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) set(e.clientX); };
  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 4;
    if (e.key === "ArrowLeft") setPos((p) => Math.max(4, p - step));
    else if (e.key === "ArrowRight") setPos((p) => Math.min(96, p + step));
    else if (e.key === "Home") setPos(4);
    else if (e.key === "End") setPos(96);
    else return;
    e.preventDefault();
  };
  return (
    <section id="cara" className="mx-auto max-w-[1280px] scroll-mt-4 px-5 py-20 sm:px-8">
      <div className="mb-8 max-w-[640px]">
        <div className="eyebrow mb-2">Tanpa internet</div>
        <h2 className="m-0 text-3xl font-extrabold tracking-[-0.03em] sm:text-5xl">Tetap jualan saat internet padam.</h2>
        <p className="mt-4 mb-0 text-[16px] text-muted">Geser ke kiri dan kanan untuk melihat perbedaan saat Wi-Fi terputus dan saat koneksi kembali normal.</p>
      </div>
      <div ref={box} onPointerDown={down} onPointerMove={move} className="relative h-[460px] cursor-ew-resize touch-pan-y overflow-hidden rounded-3xl border border-rule card-shadow select-none sm:h-[420px]">
        <Pane online />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}><Pane online={false} /></div>
        <div className="pointer-events-none absolute inset-y-0 w-px bg-ink/60" style={{ left: `${pos}%` }} />
        <div
          role="slider"
          tabIndex={0}
          aria-label="Bandingkan saat Wi-Fi terputus dengan saat koneksi kembali"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pos)}
          aria-valuetext={pos > 50 ? "Lebih banyak sisi Wi-Fi terputus" : "Lebih banyak sisi koneksi kembali"}
          onKeyDown={key}
          className="absolute top-1/2 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-rule-strong bg-white shadow-[0_8px_20px_-8px_rgba(20,28,25,.5)]"
          style={{ left: `${pos}%` }}
        >
          <span aria-hidden className="text-[13px] font-bold text-ink">‹ ›</span>
        </div>
      </div>
    </section>
  );
}
