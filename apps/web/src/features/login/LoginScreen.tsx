import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { minuteOfDay, type UserSnapshot } from "@laci/shared";
import { db, type PinState } from "../../db/schema";
import { useSession } from "../../app/session";
import { useToast } from "../../ui/Toast";
import { useNow } from "../../ui/useNow";
import { PinDots, PinPad } from "../../ui/PinPad";
import { attemptLogin, attemptOwnerLogin, isLocked, needsServerPin, roleLabel, scheduleLabel, TEXT, userChip, type ChipKind } from "./auth";
import { apiFor } from "../../sync/device";
import { RECOVERY_TEXT } from "@laci/shared";

// Dialog pemulihan jarang dipakai dan butuh internet: dimuat malas (tetap di-precache service worker).
const RecoveryDialog = lazy(() => import("../recovery/RecoveryDialog").then((m) => ({ default: m.RecoveryDialog })));

const NO_PIN_STATES: PinState[] = [];
const CHIP: Record<ChipKind, string> = {
  shift: "bg-accent-soft text-accent-ink",
  owner: "bg-line-soft text-ink",
  now: "bg-accent-soft text-accent-ink",
  outside: "bg-warn-soft text-warn",
};

/** Layar masuk (Main.dc.html): pilih nama, lalu PIN 4 digit. Bekerja offline. */
export function LoginScreen({ tenantName, timeZone, openShiftUserIds, landing }: { tenantName: string; timeZone: string; openShiftUserIds: Set<string>; landing: (u: UserSnapshot) => "jual" | "shift" | "ringkasan" | "beranda" }) {
  const { signIn, signOut, notice } = useSession();
  const toast = useToast();
  const now = useNow();
  const users = useLiveQuery(() => db.users.filter((u) => u.active).toArray(), []) ?? [];
  const pinStates = useLiveQuery(() => db.pinState.toArray(), [], NO_PIN_STATES);
  const [selId, setSelId] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [recovering, setRecovering] = useState(false);
  const busy = useRef(false);
  const sel = users.find((u) => u.id === selId) ?? null;
  const minute = minuteOfDay(now, timeZone);

  // Kunci PIN: akhir kunci lokal (kasir) atau dari server (pemilik/manajer). Selama kunci berlaku, hitung mundur tampil dan tombol angka nonaktif.
  const [serverLocks, setServerLocks] = useState<Record<string, number>>({});
  const [tick, setTick] = useState(() => Date.now());
  const st = sel ? pinStates.find((p) => p.userId === sel.id) : undefined;
  const localUntil = sel && isLocked(st, sel, tick) ? (st?.lockedUntil ?? 0) : 0;
  const lockUntil = sel ? Math.max(localUntil, serverLocks[sel.id] ?? 0) : 0;
  const lockedNow = lockUntil > tick;
  useEffect(() => {
    if (!lockUntil) return;
    setTick(Date.now());
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [lockUntil]);

  function pick(u: UserSnapshot) {
    setSelId(u.id);
    setPin("");
    setErr("");
  }

  async function press(k: string) {
    if (!sel || busy.current || lockedNow) return;
    if (k === "Hapus") return void (setPin(pin.slice(0, -1)), setErr(""));
    if (k === "Kosongkan") return void (setPin(""), setErr(""));
    if (pin.length >= 4) return;
    const next = pin + k;
    if (next.length < 4) return void (setPin(next), setErr(""));
    setPin(next);
    busy.current = true;
    try {
      const r = needsServerPin(sel) ? await attemptOwnerLogin(db, apiFor(db), sel, next, new Date(), timeZone) : await attemptLogin(db, sel, next, new Date(), timeZone);
      if (r.kind === "ok") {
        signIn(sel, landing(sel));
        toast(`Selamat bertugas, ${sel.name.split(" ")[0]}.`);
      } else {
        setPin("");
        if (r.kind === "locked") {
          setServerLocks((m) => ({ ...m, [sel.id]: r.until }));
          setTick(Date.now());
          setErr("");
        } else setErr(r.kind === "offline" ? TEXT.ownerOffline : TEXT.badPin);
      }
    } finally {
      busy.current = false;
    }
  }

  return (
    <main className="flex h-full flex-col items-center justify-center gap-4 p-4">
      <div data-card="login" className="@container flex w-[760px] max-w-full flex-wrap overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex min-w-[300px] flex-1 flex-col gap-3 border-line-soft p-7 @min-[600px]:border-r">
          <div>
            <h1 className="m-0 font-display text-2xl font-bold">Masuk ke {tenantName}</h1>
            <div className="text-sm text-muted">Pilih nama Anda, lalu masukkan PIN 4 digit.</div>
          </div>
          {notice && <div className="rounded-[10px] bg-accent-soft px-3.5 py-3 text-sm font-medium text-accent-ink">{notice}</div>}
          {users.map((u) => {
            const on = u.id === selId;
            const chip = userChip(u, openShiftUserIds.has(u.id), minute);
            return (
              <button
                key={u.id}
                type="button"
                aria-pressed={on}
                onClick={() => pick(u)}
                className={`box-border flex min-h-[68px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left ${on ? "border-accent bg-accent-soft" : "border-control bg-white"}`}
              >
                <span>
                  <span className="block font-semibold">{u.name}</span>
                  <span className="block text-[13px] text-muted">
                    {roleLabel(u.role)} · {scheduleLabel(u)}
                  </span>
                </span>
                <span className={`rounded-md px-2 py-[3px] text-xs font-semibold whitespace-nowrap ${CHIP[chip.kind]}`}>{chip.label}</span>
              </button>
            );
          })}
        </div>
        <div data-panel="pin" className="flex w-full shrink-0 flex-col items-center gap-3 bg-surface-alt p-7 @min-[600px]:w-[300px]">
          <div className="text-center font-semibold">{sel ? `PIN untuk ${sel.name}` : "Pilih nama terlebih dahulu"}</div>
          <PinDots length={pin.length} />
          <div className="min-h-5 text-center text-[13px] font-semibold text-danger">{lockedNow ? TEXT.lockedIn(lockUntil - tick) : err}</div>
          <PinPad onKey={press} disabled={!sel || lockedNow} />
          {sel?.role === "owner" && (
            <button onClick={() => setRecovering(true)} className="h-11 px-3 text-sm font-semibold text-accent-ink underline">
              Lupa PIN pemilik?
            </button>
          )}
          {sel?.role === "cashier" && <div className="text-center text-[13px] text-muted">Lupa PIN? Minta pemilik mengatur ulang PIN Anda di layar Pengguna.</div>}
        </div>
      </div>
      {recovering && (
        <Suspense fallback={null}>
        <RecoveryDialog
          onCancel={() => setRecovering(false)}
          onDone={() => {
            setRecovering(false);
            setSelId(null);
            setPin("");
            setErr("");
            signOut(RECOVERY_TEXT.doneNotice); // catatan hijau di layar masuk
            toast(RECOVERY_TEXT.doneToast);
          }}
        />
        </Suspense>
      )}
    </main>
  );
}
