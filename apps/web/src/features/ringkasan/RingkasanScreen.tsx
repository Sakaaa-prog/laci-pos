import { useLiveQuery } from "dexie-react-hooks";
import { businessDate, formatRupiah } from "@laci/shared";
import { db, type TxRow } from "../../db/schema";
import { useNow } from "../../ui/useNow";
import { METHOD_LABEL } from "../riwayat/filter";
import { MonthlyCard } from "./MonthlyCard";
import { shortRupiah, summarize } from "./summary";

const NO_ROWS: TxRow[] = [];

const Kpi = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl border border-line bg-white p-4">
    <div className="text-[13px] text-muted">{label}</div>
    <div className="num font-display text-[26px] font-bold">{value}</div>
  </div>
);

/** Ringkasan pemilik di tablet (Main.dc.html, layar Ringkasan): angka hari ini dari data lokal perangkat. */
export function RingkasanScreen({ timeZone }: { timeZone: string }) {
  const all = useLiveQuery(() => db.transactions.toArray(), [], NO_ROWS);
  const now = useNow();
  const s = summarize(all, timeZone, now);
  const max = Math.max(1, ...s.hours.map((h) => h.total));
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <div tabIndex={0} className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-6">
      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Omzet hari ini" value={formatRupiah(s.omzet)} />
        <Kpi label="Jumlah transaksi" value={String(s.count)} />
        <Kpi label="Rata-rata per transaksi" value={formatRupiah(s.average)} />
      </div>
      <div className="flex min-h-[640px] flex-[1_0_auto] gap-4">
        <section className="flex min-w-0 flex-[1.3] flex-col rounded-xl border border-line bg-white p-5">
          <div className="font-bold">Omzet per jam</div>
          <div className="mb-3 text-[13px] text-muted">Jam berjalan ditandai warna lebih tua</div>
          <div className="flex min-h-0 flex-1 items-end gap-2.5 border-b border-control">
            {s.hours.map((h) => (
              <div key={h.hour} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className="num text-xs text-muted">{h.total ? shortRupiah(h.total) : ""}</span>
                <div data-testid="bar" className="w-full rounded-t" style={{ height: h.total ? Math.max(6, Math.round((h.total / max) * 190)) : 2, background: h.current ? "#0B6E4F" : "#5F8F7E" }} />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex gap-2.5">
            {s.hours.map((h) => (
              <span key={h.hour} className="num flex-1 text-center text-xs text-muted">
                {pad(h.hour)}
              </span>
            ))}
          </div>
        </section>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <section className="flex flex-col gap-2.5 rounded-xl border border-line bg-white p-5">
            <div className="font-bold">Produk terlaris</div>
            {s.top.map((t) => (
              <div key={t.name} className="flex flex-col gap-1">
                <div className="flex justify-between text-sm">
                  <span>{t.name}</span>
                  <span className="num text-muted">{t.qty} terjual</span>
                </div>
                <div className="h-1.5 rounded-[3px] bg-line-soft">
                  <div className="h-1.5 rounded-[3px] bg-accent" style={{ width: `${t.pct}%` }} />
                </div>
              </div>
            ))}
          </section>
          <section className="flex flex-col gap-2 rounded-xl border border-line bg-white p-5">
            <div className="font-bold">Metode pembayaran</div>
            {s.methods.map((m) => (
              <div key={m.method} className="flex justify-between text-sm">
                <span>{METHOD_LABEL[m.method]}</span>
                <span className="num">
                  <span className="text-muted">{m.pct}%</span>&nbsp;&nbsp;<span className="font-semibold">{formatRupiah(m.amount)}</span>
                </span>
              </div>
            ))}
          </section>
          <MonthlyCard year={Number(businessDate(now, timeZone).slice(0, 4))} month={Number(businessDate(now, timeZone).slice(5, 7))} />
        </div>
      </div>
    </div>
  );
}
