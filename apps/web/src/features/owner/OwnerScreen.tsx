import { useEffect, useState } from "react";
import { formatDateLabel, formatRupiah, ownerReportSchema, type OwnerReport } from "@laci/shared";
import { db } from "../../db/schema";
import { apiFor } from "../../sync/device";
import { alerts, bestLine, cashLine, PERIOD_LABEL, totals, type Period } from "./ownerView";

async function cached(): Promise<OwnerReport | null> {
  const r = ownerReportSchema.safeParse((await db.meta.get("ownerReport"))?.value);
  return r.success ? r.data : null;
}

/** Ringkasan bisnis di HP pemilik (Owner.dc.html). Dihitung server lintas gerai; laporan terakhir disimpan untuk dibuka tanpa jaringan. */
export function OwnerScreen({ timeZone }: { timeZone: string }) {
  const [report, setReport] = useState<OwnerReport | null>(null);
  const [period, setPeriod] = useState<Period>("today");
  const [open, setOpen] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await apiFor(db).ownerReport();
        await db.meta.put({ key: "ownerReport", value: r });
        if (alive) setReport(r);
      } catch {
        const c = await cached();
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

  if (!report) return <div data-screen="owner" className="min-h-0 flex-1" />;
  const t = totals(report, period);
  const max = Math.max(1, ...report.outlets.map((o) => o[period].omzet));
  const openId = open === undefined ? report.outlets[0]?.id : open;
  const toggle = (on: boolean) => `flex-1 h-11 rounded-[9px] text-center font-semibold ${on ? "bg-accent text-white" : "bg-transparent text-ink"}`;

  return (
    <div data-screen="owner" className="box-border flex min-h-0 flex-1 flex-col gap-4 overflow-auto bg-line-faint px-4 py-6">
      <div>
        <div className="text-[13px] text-muted">Semua gerai · {formatDateLabel(new Date(), timeZone)}</div>
        <div className="font-display text-[22px] font-bold">Ringkasan bisnis</div>
      </div>
      <div className="flex gap-1 rounded-xl border border-line bg-white p-1">
        <button aria-pressed={period === "today"} onClick={() => setPeriod("today")} className={toggle(period === "today")}>
          Hari ini
        </button>
        <button aria-pressed={period === "week"} onClick={() => setPeriod("week")} className={toggle(period === "week")}>
          7 hari
        </button>
      </div>
      <div className="rounded-2xl bg-ink p-5 text-white">
        <div className="text-[13px] text-[#C9D3CE]">Omzet {PERIOD_LABEL[period]}</div>
        <div className="num font-display text-[38px] font-bold">{formatRupiah(t.omzet)}</div>
        <div className="num text-sm text-[#C9D3CE]">
          {t.trx} transaksi di {t.outlets} gerai
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <div className="font-bold">Per gerai</div>
        {report.outlets.map((o) => {
          const p = o[period];
          const on = openId === o.id;
          return (
            <div key={o.id} className="overflow-hidden rounded-xl border border-line bg-white">
              <button aria-expanded={on} onClick={() => setOpen(on ? null : o.id)} className="box-border flex min-h-16 w-full flex-col justify-center gap-2 px-4 py-3">
                <span className="flex w-full justify-between">
                  <span className="font-semibold">{o.name}</span>
                  <span className="num font-semibold">{formatRupiah(p.omzet)}</span>
                </span>
                <span className="block h-1.5 w-full rounded-[3px] bg-line-soft">
                  <span className="block h-1.5 rounded-[3px] bg-accent" style={{ width: `${Math.round((p.omzet / max) * 100)}%` }} />
                </span>
              </button>
              {on && (
                <div className="flex flex-col gap-1 border-t border-line-faint px-4 pb-3.5 pt-2.5 text-sm text-muted">
                  <span>
                    {p.trx} transaksi · rata-rata {formatRupiah(p.trx ? Math.round(p.omzet / p.trx) : 0)}
                  </span>
                  <span>Terlaris: {bestLine(p)}</span>
                  <span>{cashLine(p, period)}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-col gap-2">
        <div className="font-bold">Perlu tindak lanjut</div>
        {alerts(report).map((a) => (
          <div key={a.text} className={`rounded-xl px-4 py-3 text-sm font-medium ${a.tone === "danger" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn"}`}>
            {a.text}
          </div>
        ))}
      </div>
    </div>
  );
}
