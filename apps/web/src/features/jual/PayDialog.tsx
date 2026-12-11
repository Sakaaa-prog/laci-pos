import { useEffect, useState } from "react";
import { cashSuggestions, formatRupiah, type QrisCharge } from "@laci/shared";
import { db } from "../../db/schema";
import { apiFor } from "../../sync/device";
import { useConnectivity } from "../../sync/connectivity";
import type { TxRow } from "../../db/schema";

type Method = TxRow["method"];
export interface PayResult {
  method: Method;
  tendered: number | null;
  reference: string | null;
  providerRef: string | null;
}

const LABEL: Record<Method, string> = { tunai: "Tunai", qris: "QRIS", debit: "Debit", transfer: "Transfer" };
const CONFIRM: Record<Method, string> = { tunai: "Terima tunai", qris: "Dana QRIS telah diterima", debit: "Pembayaran debit disetujui", transfer: "Dana transfer telah diterima" };

const REF_CFG = (total: number) => ({
  debit: { title: "Pembayaran debit melalui mesin EDC", help: `Proses pembayaran sebesar ${formatRupiah(total)} pada mesin EDC, lalu catat nomor referensi dari slip.`, label: "Nomor referensi atau 4 digit akhir kartu", ph: "Contoh: 4821" },
  transfer: { title: "Pembayaran transfer bank", help: "Rekening tujuan: BCA 123 456 7890 a.n. Kedai Pelita. Konfirmasi setelah dana tercatat pada mutasi rekening.", label: "Nama pengirim atau nomor referensi", ph: "Contoh: Transfer Bu Maya" },
});

/** Kisi 17×17 penanda kode QRIS, dihitung seperti di desain. Kode sungguhan datang dari penyedia pada integrasi nyata. */
function QrGrid({ total, dim }: { total: number; dim: boolean }) {
  const cells: boolean[] = [];
  for (let r = 0; r < 17; r++)
    for (let c = 0; c < 17; c++) {
      const fr: [number, number] | null = r < 5 && c < 5 ? [r, c] : r < 5 && c >= 12 ? [r, c - 12] : r >= 12 && c < 5 ? [r - 12, c] : null;
      cells.push(fr ? fr[0] === 0 || fr[0] === 4 || fr[1] === 0 || fr[1] === 4 || (fr[0] === 2 && fr[1] === 2) : (r * 31 + c * 17 + r * c * 13 + total) % 7 < 3);
    }
  return (
    <div className="grid flex-none rounded-[10px] border border-control p-2.5" style={{ gridTemplateColumns: "repeat(17,8px)", gridAutoRows: "8px", opacity: dim ? 0.25 : 1 }} aria-hidden="true">
      {cells.map((d, i) => (
        <div key={i} style={{ width: 8, height: 8, background: d ? "#1B2421" : "#fff" }} />
      ))}
    </div>
  );
}

/** Dialog pembayaran: Tunai, QRIS (hanya online), Debit, dan Transfer. */
export function PayDialog({ total, onClose, onConfirm }: { total: number; onClose: () => void; onConfirm: (p: PayResult) => void }) {
  const online = useConnectivity();
  const [method, setMethod] = useState<Method>("tunai");
  const [cash, setCash] = useState(0);
  const [ref, setRef] = useState("");
  const [charge, setCharge] = useState<QrisCharge | null>(null);
  const [tick, setTick] = useState(0);

  // QRIS dibuat lewat server (PaymentProvider); kode berlaku 5 menit lalu dibuat ulang.
  useEffect(() => {
    if (method !== "qris" || !online) return;
    let cancelled = false;
    apiFor(db)
      .createQris(total)
      .then((c) => {
        if (cancelled) return;
        setCharge(c);
        setTimeout(() => !cancelled && setTick((t) => t + 1), Math.max(1000, c.expiresAt - Date.now()));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [method, online, total, tick]);

  const change = cash - total;
  const chg = cash === 0 ? { box: "bg-chip text-muted", label: "Kembalian", value: "—" } : change >= 0 ? { box: "bg-accent-soft text-accent-ink", label: "Kembalian", value: formatRupiah(change) } : { box: "bg-danger-soft text-danger", label: "Kurang bayar", value: formatRupiah(-change) };
  const isRef = method === "debit" || method === "transfer";
  const disabled = method === "tunai" ? cash < total : method === "qris" ? !online || !charge : isRef ? ref.trim() === "" : false;
  const cfg = isRef ? REF_CFG(total)[method] : null;
  const pick = (m: Method) => {
    setMethod(m);
    setRef("");
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center">
      <button aria-label="Tutup pembayaran" onClick={onClose} className="absolute inset-0 bg-[rgba(27,36,33,.5)]" />
      <div role="dialog" aria-label="Pembayaran" className="relative flex w-[680px] flex-col gap-4 rounded-2xl bg-white p-6">
        <div className="flex items-baseline justify-between">
          <span className="text-base font-semibold">Total tagihan</span>
          <span className="num font-display text-4xl font-bold">{formatRupiah(total)}</span>
        </div>
        <div className="flex gap-2">
          {(Object.keys(LABEL) as Method[]).map((m) => (
            <button key={m} aria-pressed={method === m} onClick={() => pick(m)} className={`h-12 flex-1 rounded-[10px] border font-semibold ${method === m ? "border-accent bg-accent-soft text-accent-ink" : "border-control bg-white text-ink"}`}>
              {LABEL[m]}
            </button>
          ))}
        </div>

        {method === "tunai" && (
          <div className="flex min-h-[230px] flex-col gap-3">
            <div className="text-sm text-muted">Uang diterima</div>
            <div className="flex flex-wrap gap-2">
              {cashSuggestions(total).map((v, i) => (
                <button key={v} onClick={() => setCash(v)} className="ghost h-12 rounded-[10px] border border-control px-[18px] font-semibold">
                  {i === 0 ? "Uang pas" : formatRupiah(v)}
                </button>
              ))}
            </div>
            <input aria-label="Uang diterima" inputMode="numeric" placeholder="Nominal lain" value={cash ? String(cash) : ""} onChange={(e) => setCash(parseInt(e.target.value.replace(/\D/g, ""), 10) || 0)} className="box-border h-14 rounded-[10px] border border-control px-4 text-[22px] text-ink" />
            <div className={`flex items-baseline justify-between rounded-[10px] px-4 py-3 ${chg.box}`}>
              <span className="font-semibold">{chg.label}</span>
              <span className="num font-display text-[26px] font-bold">{chg.value}</span>
            </div>
          </div>
        )}

        {method === "qris" && (
          <div className="flex min-h-[230px] items-center gap-5">
            <QrGrid total={total} dim={!online} />
            <div className="flex flex-1 flex-col gap-2">
              {online ? (
                <>
                  <div className="font-semibold">Minta pelanggan memindai kode QRIS.</div>
                  <div className="text-sm text-muted">Kode berlaku 5 menit dan hanya untuk tagihan ini. Konfirmasi setelah dana diterima.</div>
                </>
              ) : (
                <div className="rounded-[10px] bg-warn-soft px-3.5 py-3 font-semibold text-warn">QRIS memerlukan koneksi internet. Perangkat sedang offline; gunakan metode lain.</div>
              )}
            </div>
          </div>
        )}

        {cfg && (
          <div className="flex min-h-[230px] flex-col gap-3">
            <div className="font-semibold">{cfg.title}</div>
            <div className="text-sm text-muted">{cfg.help}</div>
            <label htmlFor="ref" className="text-sm font-semibold">
              {cfg.label}
            </label>
            <input id="ref" placeholder={cfg.ph} value={ref} onChange={(e) => setRef(e.target.value)} className="box-border h-[52px] rounded-[10px] border border-control px-4 text-lg text-ink" />
          </div>
        )}

        <div className="flex gap-2.5">
          <button onClick={onClose} className="ghost h-14 w-[120px] rounded-xl border border-control font-semibold">
            Batal
          </button>
          <button
            disabled={disabled}
            onClick={() => onConfirm({ method, tendered: method === "tunai" ? cash : null, reference: isRef ? ref.trim() : null, providerRef: method === "qris" ? (charge?.providerRef ?? null) : null })}
            className="h-14 flex-1 rounded-xl bg-accent text-[17px] font-bold text-white"
          >
            {CONFIRM[method]}
          </button>
        </div>
      </div>
    </div>
  );
}
