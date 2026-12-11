import { useEffect, useState } from "react";
import type { MonthlyReport } from "@laci/shared";
import { db } from "../../db/schema";
import { apiFor } from "../../sync/device";
import { cachedMonthly, monthBars, monthTotalLabel, saveMonthly } from "./monthly";

/** Omzet bulanan 12 bulan tahun berjalan (Main.dc.html). Dihitung server; laporan terakhir dipakai saat offline. */
export function MonthlyCard({ year, month }: { year: number; month: number }) {
  const [report, setReport] = useState<MonthlyReport | null>(null);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await apiFor(db).monthlyReport();
        await saveMonthly(r);
        if (alive) setReport(r);
      } catch {
        const c = await cachedMonthly();
        if (alive && c) setReport((cur) => cur ?? c);
      }
    };
    void load();
    const id = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  const r = report ?? { year, currentMonth: month, months: Array<number>(12).fill(0) };
  const bars = monthBars(r);
  return (
    <section aria-label="Omzet bulanan" className="flex flex-col gap-2 rounded-xl border border-line bg-white p-5">
      <div className="flex items-baseline justify-between">
        <div className="font-bold">Omzet bulanan</div>
        <div className="text-[13px] text-muted">{r.year} · dalam juta rupiah</div>
      </div>
      <div className="text-[13px] text-muted">
        Diperbarui otomatis dari transaksi; void tidak dihitung. Bulan berjalan: <span className="num font-semibold text-ink">{monthTotalLabel(r)}</span>
      </div>
      <div className="mt-1.5 flex h-[140px] items-end gap-1.5 border-b border-control">
        {bars.map((m) => (
          <div key={m.name} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-[3px]">
            <span data-testid="month-label" className="num text-xs text-muted">
              {m.label}
            </span>
            <div data-testid="month-bar" className="w-full rounded-t-[3px]" style={{ height: m.px, background: m.bg }} />
          </div>
        ))}
      </div>
      <div className="flex gap-1.5">
        {bars.map((m) => (
          <span key={m.name} className="min-w-0 flex-1 text-center text-xs text-muted">
            {m.name}
          </span>
        ))}
      </div>
    </section>
  );
}
