import { useState } from "react";
import type { UserSnapshot } from "@laci/shared";
import { db, type TxRow } from "../../db/schema";
import { PinDots, PinPad } from "../../ui/PinPad";
import { requestVoid, VOID_REASONS, VOID_TEXT } from "./void";

/** Dialog "Void transaksi" (kasir) lalu "Permintaan telah dikirim", persis desain Main.dc.html. */
export function VoidDialog({ tx, label, user, onClose }: { tx: TxRow; label: string; user: UserSnapshot; onClose: () => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  if (sent) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(27,36,33,.5)]">
        <div role="dialog" aria-label="Permintaan terkirim" className="flex w-[440px] flex-col items-center gap-3.5 rounded-2xl bg-white p-7 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#0B6E4F" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 7v5l3 2" />
              <circle cx="12" cy="12" r="9" />
            </svg>
          </div>
          <div className="font-display text-[22px] font-bold">Permintaan telah dikirim</div>
          <div className="text-sm text-muted">Penghapusan transaksi {label} menunggu persetujuan pemilik. Permintaan diteruskan ke dasbor pemilik beserta notifikasi.</div>
          <button onClick={onClose} className="h-[52px] w-full rounded-xl bg-accent font-bold text-white">
            Mengerti
          </button>
        </div>
      </div>
    );
  }

  const press = (k: string) => {
    if (k === "Hapus") setPin(pin.slice(0, -1));
    else if (k === "Kosongkan") setPin("");
    else if (pin.length < 4) setPin(pin + k);
    setErr("");
  };
  const enter = async () => {
    if (busy) return;
    if (!reason?.trim()) return setErr(VOID_TEXT.needReason);
    setBusy(true);
    try {
      const r = await requestVoid(db, user, tx, label, reason, pin);
      if (r === "bad_pin") {
        setPin("");
        setErr(VOID_TEXT.badPin);
      } else setSent(true);
    } finally {
      setBusy(false);
    }
  };
  const custom = reason && !(VOID_REASONS as readonly string[]).includes(reason) ? reason : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button aria-label="Tutup" onClick={onClose} className="absolute inset-0 bg-[rgba(27,36,33,.5)]" />
      <div role="dialog" aria-label="Void transaksi" className="relative flex w-[520px] flex-col gap-3.5 rounded-2xl bg-white p-6">
        <div>
          <div className="font-display text-[22px] font-bold">Void transaksi {label}</div>
          <div className="text-sm text-muted">{VOID_TEXT.info(tx.total)}</div>
        </div>
        <div>
          <div className="mb-2 text-[13px] font-semibold text-muted">Alasan (wajib)</div>
          <div className="flex flex-wrap gap-2">
            {VOID_REASONS.map((r) => (
              <button
                key={r}
                aria-pressed={reason === r}
                onClick={() => {
                  setReason(r);
                  setErr("");
                }}
                className={`h-11 rounded-[10px] border px-3.5 text-sm font-semibold ${reason === r ? "border-accent bg-accent-soft text-accent-ink" : "border-control bg-white text-ink"}`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <input
          aria-label="Alasan lain"
          placeholder="Atau ketik alasan lain"
          value={custom}
          onChange={(e) => {
            setReason(e.target.value.trim() ? e.target.value : null);
            setErr("");
          }}
          className="box-border h-12 rounded-[10px] border border-control px-3.5 text-ink"
        />
        <div className="flex flex-col items-center gap-2 rounded-xl bg-[#F6F8F7] p-3.5">
          <div className="text-center text-sm font-semibold">{VOID_TEXT.pinPrompt}</div>
          <PinDots length={pin.length} />
          <div className="min-h-[18px] text-[13px] font-semibold text-danger">{err}</div>
          <PinPad wide onKey={press} />
        </div>
        <div className="flex gap-2.5">
          <button onClick={onClose} className="ghost h-[52px] w-[120px] rounded-xl border border-control font-semibold">
            Batal
          </button>
          <button onClick={enter} disabled={pin.length < 4} className="h-[52px] flex-1 rounded-xl bg-accent font-bold text-white">
            Enter
          </button>
        </div>
      </div>
    </div>
  );
}
