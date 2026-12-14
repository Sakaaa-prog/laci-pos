import { useEffect, useRef, useState } from "react";
import { RECOVERY_TEXT, formatRecoveryCode } from "@laci/shared";
import { db } from "../../db/schema";
import { apiFor } from "../../sync/device";
import { countdown } from "../login/auth";
import { getRecoveryLock, setRecoveryLock, submitRecovery } from "./recovery";

const field = "box-border h-12 w-full min-w-0 rounded-[10px] border border-control px-3.5 text-ink";

/** Dialog "Pulihkan akses pemilik" (Main.dc.html): kode pemulihan + PIN baru. Percobaan dibatasi dan dihitung server; hitung mundur kunci tampil di sini. */
export function RecoveryDialog({ onCancel, onDone }: { onCancel: () => void; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [err, setErr] = useState("");
  const [until, setUntil] = useState(getRecoveryLock());
  const [now, setNow] = useState(Date.now());
  const busy = useRef(false);
  const locked = until > now;

  useEffect(() => {
    if (!until) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 4);
  const submit = async () => {
    if (locked || busy.current) return;
    busy.current = true;
    try {
      const r = await submitRecovery(apiFor(db), code, pin, pin2);
      if (r.kind === "ok") {
        setRecoveryLock(0);
        onDone();
      } else if (r.kind === "locked") {
        setRecoveryLock(r.until);
        setUntil(r.until);
        setNow(Date.now());
        setErr("");
      } else setErr(r.text);
    } finally {
      busy.current = false;
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center">
      <button aria-label="Tutup pemulihan PIN" onClick={onCancel} className="absolute inset-0 bg-[rgba(27,36,33,.5)]" />
      <div role="dialog" aria-label="Pulihkan akses pemilik" className="relative flex max-h-[740px] w-[520px] max-w-[calc(100vw-24px)] flex-col gap-3.5 overflow-auto rounded-2xl bg-white p-6">
        <div>
          <div className="font-display text-[22px] font-bold">Pulihkan akses pemilik</div>
          <div className="text-sm text-muted">Masukkan kode pemulihan yang dibuat di layar Pengaturan, lalu buat PIN baru.</div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="rcode" className="text-sm font-semibold">Kode pemulihan</label>
          <input id="rcode" placeholder="XXXX-XXXX-XXXX" autoComplete="off" value={code} onChange={(e) => { setCode(formatRecoveryCode(e.target.value)); if (!locked) setErr(""); }} disabled={locked} className={`${field} num text-lg tracking-[1px]`} />
        </div>
        <div className="flex gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor="rpin" className="text-sm font-semibold">PIN baru</label>
            <input id="rpin" type="password" inputMode="numeric" maxLength={4} autoComplete="off" placeholder="4 digit" value={pin} onChange={(e) => { setPin(digits(e.target.value)); if (!locked) setErr(""); }} disabled={locked} className={`${field} num`} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor="rpin2" className="text-sm font-semibold">Ulangi PIN</label>
            <input id="rpin2" type="password" inputMode="numeric" maxLength={4} autoComplete="off" placeholder="4 digit" value={pin2} onChange={(e) => { setPin2(digits(e.target.value)); if (!locked) setErr(""); }} disabled={locked} className={`${field} num`} />
          </div>
        </div>
        <div className="text-[13px] text-muted">Jika kode hilang, hubungi penyedia Laci untuk verifikasi dan pengaturan ulang PIN pemilik.</div>
        <div role="alert" className="min-h-[18px] text-[13px] font-semibold text-danger">{locked ? RECOVERY_TEXT.lockedIn(countdown(until - now)) : err}</div>
        <div className="flex gap-2.5">
          <button onClick={onCancel} className="ghost h-[52px] w-[120px] rounded-xl border border-control font-semibold">Batal</button>
          <button onClick={submit} disabled={locked} className="h-[52px] flex-1 rounded-xl bg-accent text-base font-bold text-white">Pulihkan akses</button>
        </div>
      </div>
    </div>
  );
}
