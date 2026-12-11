import { useState } from "react";
import { cashSuggestions, formatRupiah } from "@laci/shared";

/** Dialog pembayaran. Irisan 3: Tunai. QRIS, Debit, dan Transfer ditambahkan di irisan 6. */
export function PayDialog({ total, onClose, onConfirm }: { total: number; onClose: () => void; onConfirm: (p: { method: "tunai"; tendered: number; reference: null }) => void }) {
  const [cash, setCash] = useState(0);
  const change = cash - total;
  const chg = cash === 0 ? { box: "bg-chip text-muted", label: "Kembalian", value: "—" } : change >= 0 ? { box: "bg-accent-soft text-accent-ink", label: "Kembalian", value: formatRupiah(change) } : { box: "bg-danger-soft text-danger", label: "Kurang bayar", value: formatRupiah(-change) };
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center">
      <button aria-label="Tutup pembayaran" onClick={onClose} className="absolute inset-0 bg-[rgba(27,36,33,.5)]" />
      <div role="dialog" aria-label="Pembayaran" className="relative flex w-[680px] flex-col gap-4 rounded-2xl bg-white p-6">
        <div className="flex items-baseline justify-between">
          <span className="text-base font-semibold">Total tagihan</span>
          <span className="num font-display text-4xl font-bold">{formatRupiah(total)}</span>
        </div>
        <div className="flex gap-2">
          <button aria-pressed className="h-12 flex-1 rounded-[10px] border border-accent bg-accent-soft font-semibold text-accent-ink">
            Tunai
          </button>
        </div>
        <div className="flex min-h-[230px] flex-col gap-3">
          <div className="text-sm text-muted">Uang diterima</div>
          <div className="flex flex-wrap gap-2">
            {cashSuggestions(total).map((v, i) => (
              <button key={v} onClick={() => setCash(v)} className="ghost h-12 rounded-[10px] border border-control px-[18px] font-semibold">
                {i === 0 ? "Uang pas" : formatRupiah(v)}
              </button>
            ))}
          </div>
          <input
            aria-label="Uang diterima"
            inputMode="numeric"
            placeholder="Nominal lain"
            value={cash ? String(cash) : ""}
            onChange={(e) => setCash(parseInt(e.target.value.replace(/\D/g, ""), 10) || 0)}
            className="box-border h-14 rounded-[10px] border border-control px-4 text-[22px] text-ink"
          />
          <div className={`flex items-baseline justify-between rounded-[10px] px-4 py-3 ${chg.box}`}>
            <span className="font-semibold">{chg.label}</span>
            <span className="num font-display text-[26px] font-bold">{chg.value}</span>
          </div>
        </div>
        <div className="flex gap-2.5">
          <button onClick={onClose} className="ghost h-14 w-[120px] rounded-xl border border-control font-semibold">
            Batal
          </button>
          <button disabled={cash < total} onClick={() => onConfirm({ method: "tunai", tendered: cash, reference: null })} className="h-14 flex-1 rounded-xl bg-accent text-[17px] font-bold text-white">
            Terima tunai
          </button>
        </div>
      </div>
    </div>
  );
}
