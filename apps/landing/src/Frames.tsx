import type { ReactNode } from "react";
import { useDemo } from "./store";

function NetPill({ dark = true }: { dark?: boolean }) {
  const d = useDemo();
  return (
    <button onClick={d.toggleNet} aria-pressed={d.offline} className={`t press flex h-8 flex-none items-center gap-2 rounded-full border px-3 text-[12px] font-semibold ${dark ? "border-white/25 hover:bg-white/10" : "border-[#C3CBC6] hover:bg-[#F2F5F3]"}`}>
      <span className={`h-2 w-2 rounded-full ${d.offline ? "bg-[#F59E0B]" : "bg-[#4ADE80]"}`} />
      {d.offline ? "Offline" : "Online"}
      {d.queue > 0 && <span className="num rounded-full bg-[#F59E0B] px-1.5 text-[10px] font-bold text-[#1B2421]">{d.queue}</span>}
    </button>
  );
}

/** Tablet kasir lanskap tanpa chrome peramban: bezel tipis, bayangan lembut. */
export function TabletFrame({ children, subtitle = "Dimas · Shift berjalan", tall = false, glass = false }: { children: ReactNode; subtitle?: string; tall?: boolean; glass?: boolean }) {
  return (
    <div className={glass ? "device-glass rounded-[26px] p-2" : "rounded-[26px] bg-[#1B2421] p-2 shadow-[0_2px_0_rgba(255,255,255,.08)_inset,0_40px_70px_-30px_rgba(20,28,25,.55),0_12px_24px_-12px_rgba(20,28,25,.3)] sm:p-2.5"}>
      <div className={`flex flex-col overflow-hidden rounded-[18px] bg-[#EEF0EE] text-ink ${tall ? "sm:h-[500px]" : "sm:h-[440px]"}`}>
        <div className={`flex h-11 flex-none items-center justify-between gap-3 px-4 text-white ${glass ? "bg-[#13221D]" : "bg-[#1B2421]"}`}>
          <div className="min-w-0 truncate text-[13px] font-semibold">Usaha Anda <span className="font-normal text-[#C9D3CE]">· {subtitle}</span></div>
          <NetPill />
        </div>
        {children}
      </div>
    </div>
  );
}

/** HP pemilik potret: layar Owner. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-[286px] rounded-[34px] bg-[#1B2421] p-2 shadow-[0_2px_0_rgba(255,255,255,.08)_inset,0_40px_70px_-30px_rgba(20,28,25,.55)]">
      <div className="flex h-[540px] flex-col overflow-hidden rounded-[26px] bg-[#EEF0EE] text-ink">
        <div className="flex h-10 flex-none items-center justify-between bg-[#1B2421] px-4 text-white">
          <span className="text-[12px] font-semibold">Hendra · Pemilik</span>
          <span className="text-[11px] text-[#C9D3CE]">Beranda</span>
        </div>
        {children}
      </div>
    </div>
  );
}
