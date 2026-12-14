import type { ReactNode } from "react";
import { formatDateTimeLabel } from "@laci/shared";
import { useSession, type Screen } from "./session";
import { NetStatus } from "./NetStatus";
import { useNow } from "../ui/useNow";

const ICONS: Record<Screen, ReactNode> = {
  beranda: <path d="M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5" />,
  jual: (<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>),
  riwayat: (<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  shift: (<><rect x="3" y="7" width="18" height="12" rx="2" /><path d="M3 11h18M7 15h3" /></>),
  ringkasan: <path d="M5 20V11M12 20V4M19 20v-6" />,
  menu: <path d="M5 5h14M5 10h14M5 15h9M5 20h6" />,
  pengguna: (<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14c2.8 0 4.5 1.8 4.5 4.5" /></>),
  pengaturan: (<><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>),
  audit: <path d="M9 4h6l1 2h3v14H5V6h3l1-2zM9 12h6M9 16h4" />,
};
const LABEL: Record<Screen, string> = { beranda: "Beranda", jual: "Jual", riwayat: "Riwayat", shift: "Shift", ringkasan: "Ringkasan", menu: "Menu", pengguna: "Pengguna", pengaturan: "Pengaturan", audit: "Audit" };

/** Navigasi per peran (desain): kasir = Jual, Riwayat, Shift; pemilik = Riwayat, Shift, Ringkasan, Menu, Pengguna, Pengaturan, Audit (Menu, Pengguna, dan Pengaturan hanya untuk peran pemilik). */
export const navFor = (role: "owner" | "manager" | "cashier", ownerDevice = false): Screen[] => (ownerDevice && role !== "cashier" ? ["beranda", ...navFor(role)] : role === "cashier" ? ["jual", "riwayat", "shift"] : role === "owner" ? ["riwayat", "shift", "ringkasan", "menu", "pengguna", "pengaturan", "audit"] : ["riwayat", "shift", "ringkasan", "audit"]);

export function Shell({ tenantName, timeZone, shiftLine, pending, onLogout, showNav = true, ownerDevice = false, children }: { tenantName: string; timeZone: string; shiftLine: string; pending?: number; onLogout: () => void; showNav?: boolean; ownerDevice?: boolean; children: ReactNode }) {
  const { user, screen, go } = useSession();
  const now = useNow();
  if (!user) return null;
  return (
    <div className="flex h-full">
      {showNav && (
        <nav aria-label="Menu utama" className="flex w-[88px] flex-none flex-col items-center gap-2 overflow-y-auto bg-ink py-4">
          <div className="mb-4 font-display text-[22px] font-bold text-white">Laci</div>
          {navFor(user.role, ownerDevice).map((s) => (
            <button
              key={s}
              onClick={() => go(s)}
              aria-current={screen === s ? "page" : undefined}
              className={`flex h-[72px] w-[72px] flex-none flex-col items-center justify-center gap-1.5 rounded-xl text-xs font-semibold ${screen === s ? "bg-accent text-white" : "text-nav-muted"}`}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {ICONS[s]}
              </svg>
              {LABEL[s]}
            </button>
          ))}
        </nav>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className={`flex h-16 flex-none items-center justify-between gap-3 border-b border-line bg-white ${showNav ? "px-6" : "px-4"}`}>
          <div className="min-w-0">
            <h1 className="m-0 truncate text-base font-bold">{tenantName}</h1>
            <div className="truncate text-[13px] text-muted">{shiftLine}</div>
          </div>
          <div className="flex flex-none items-center gap-3">
            {/* Di HP pemilik tanggal dan pil jaringan sudah ada di layar Owner; header cukup nama dan tombol Keluar. */}
            {showNav && <span className="num text-sm text-muted">{formatDateTimeLabel(now, timeZone)}</span>}
            {showNav && <NetStatus pending={pending} />}
            <button onClick={onLogout} className="ghost h-11 rounded-[10px] border border-control px-3.5 text-sm font-semibold">
              Keluar
            </button>
          </div>
        </header>
        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
