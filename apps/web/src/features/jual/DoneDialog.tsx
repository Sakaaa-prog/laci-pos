import { formatClock, formatRupiah } from "@laci/shared";
import type { TxRow } from "../../db/schema";
import { useConnectivity } from "../../sync/connectivity";

const METHOD: Record<TxRow["method"], string> = { tunai: "Tunai", qris: "QRIS", debit: "Debit", transfer: "Transfer" };
export const methodLabel = (m: TxRow["method"]) => METHOD[m];

/** Layar sukses pembayaran. Tombol cetak dan WhatsApp ditambahkan di irisan 9. */
export function DoneDialog({ tx, label, timeZone, onNew }: { tx: TxRow; label: string; timeZone: string; onNew: () => void }) {
  const online = useConnectivity();
  const cash = tx.method === "tunai";
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[rgba(27,36,33,.5)]">
      <div role="dialog" aria-label="Pembayaran berhasil" className="flex w-[480px] flex-col items-center gap-3.5 rounded-2xl bg-white p-7 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#0B6E4F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </div>
        <div className="font-display text-2xl font-bold">Pembayaran berhasil</div>
        <div className="num text-muted">
          {label} · {formatClock(new Date(tx.createdAt), timeZone)} · {methodLabel(tx.method)}
        </div>
        <div className="box-border flex w-full items-baseline justify-between rounded-xl bg-chip px-4 py-3.5">
          <span className="font-semibold">{cash ? "Kembalian" : "Total dibayar"}</span>
          <span className="num font-display text-[30px] font-bold">{formatRupiah(cash ? (tx.tendered ?? tx.total) - tx.total : tx.total)}</span>
        </div>
        {tx.sync === "pending" && !online && <div className="box-border w-full rounded-[10px] bg-warn-soft px-3.5 py-2.5 text-sm font-semibold text-warn">Tersimpan di perangkat. Akan disinkronkan saat koneksi tersedia.</div>}
        <button onClick={onNew} className="h-14 w-full rounded-xl bg-accent text-[17px] font-bold text-white">
          Transaksi baru
        </button>
      </div>
    </div>
  );
}
