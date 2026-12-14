import { useCallback, useEffect, useRef, useState } from "react";
import { formatDateLabel, formatRupiah, ownerReportSchema, type OwnerReport, type OwnerVoid } from "@laci/shared";
import { useSession } from "../../app/session";
import { db } from "../../db/schema";
import { apiFor } from "../../sync/device";
import { useConnectivity } from "../../sync/connectivity";
import { ApiError } from "../../sync/api";
import { setOwnerAuth } from "../../sync/ownerSession";
import { enablePush, PUSH_TEXT, pushState, subscribeToPush, type PushState } from "../../sync/pushClient";
import { PinDots, PinPad } from "../../ui/PinPad";
import { useToast } from "../../ui/Toast";
import { TEXT } from "../login/auth";
import { alerts, bestLine, cashLine, PERIOD_LABEL, pendingCount, totals, VOID_TEXT, voidHead, voidMeta, voidStatus, type Period } from "./ownerView";

async function cached(): Promise<OwnerReport | null> {
  const r = ownerReportSchema.safeParse((await db.meta.get("ownerReport"))?.value);
  return r.success ? r.data : null;
}

/** Ringkasan bisnis di HP pemilik (Owner.dc.html). Dihitung server lintas gerai; laporan terakhir disimpan untuk dibuka tanpa jaringan. */
export function OwnerScreen({ timeZone }: { timeZone: string }) {
  const [report, setReport] = useState<OwnerReport | null>(null);
  const [period, setPeriod] = useState<Period>("today");
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const { user } = useSession();
  const toast = useToast();
  const online = useConnectivity();
  const alive = useRef(true);
  const [ps, setPs] = useState<PushState>(() => pushState());

  // Lembar PIN pemilik. Kunci berasal dari sisa waktu yang dikirim server (retryAfterSec), bukan penghitung lokal saja.
  const [sheet, setSheet] = useState<{ v: OwnerVoid; decision: "approve" | "reject" } | null>(null);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [lockUntil, setLockUntil] = useState(0);
  const [tick, setTick] = useState(() => Date.now());
  const busy = useRef(false);
  const lockedNow = lockUntil > tick;

  const load = useCallback(async () => {
    try {
      const r = await apiFor(db).ownerReport();
      await db.meta.put({ key: "ownerReport", value: r });
      if (alive.current) setReport(r);
    } catch {
      const c = await cached();
      if (alive.current && c) setReport((cur) => cur ?? c);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    const id = setInterval(load, 60_000);
    // Segarkan segera saat koneksi pulih atau aplikasi kembali terlihat (tidak menunggu putaran 60 detik).
    const refresh = () => void load();
    const onVisible = () => !document.hidden && refresh();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive.current = false;
      clearInterval(id);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useEffect(() => {
    if (!lockUntil) return;
    setTick(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      setTick(now);
      if (now >= lockUntil) {
        setLockUntil(0);
        setErr("");
        setPin("");
      }
    }, 1000);
    return () => clearInterval(id);
  }, [lockUntil]);

  // Izin sudah diberikan: daftarkan ulang langganan ke server secara senyap (setelah masuk lagi, atau kunci server berganti).
  useEffect(() => {
    if (ps === "granted" && online) void subscribeToPush(apiFor(db)).catch(() => undefined);
  }, [ps, online]);

  function openSheet(v: OwnerVoid, decision: "approve" | "reject") {
    if (!online) return void toast(TEXT.ownerOffline);
    setSheet({ v, decision });
    setPin("");
    setErr("");
  }
  const closeSheet = () => {
    setSheet(null);
    setPin("");
    setErr("");
  };

  async function submit(code: string, sh: NonNullable<typeof sheet>) {
    const api = apiFor(db);
    try {
      setOwnerAuth((await api.pinLogin(user!.id, code)).token);
    } catch (e) {
      setPin("");
      if (e instanceof ApiError && e.status === 423) {
        setLockUntil(Date.now() + (e.retryAfterSec ?? 300) * 1000);
        setTick(Date.now());
        setErr("");
      } else if (e instanceof ApiError && e.status === 401) setErr(VOID_TEXT.badPin(e.triesLeft ?? 0));
      else {
        closeSheet();
        toast(TEXT.ownerOffline);
      }
      return;
    }
    try {
      const res = await api.voidDecide({ requestId: sh.v.id, decision: sh.decision, auditId: crypto.randomUUID(), receipt: sh.v.receipt });
      closeSheet();
      // Void yang disetujui langsung hilang dari Beranda (riwayatnya ada di menu Riwayat); yang ditolak tetap tampil dengan status.
      setReport((r) => r && { ...r, voids: r.voids.flatMap((v) => (v.id !== sh.v.id ? [v] : res.status === "approved" ? [] : [{ ...v, status: res.status, decidedAt: res.decidedAt }])) });
      if (res.applied) toast(sh.decision === "approve" ? VOID_TEXT.approved(sh.v.receipt) : VOID_TEXT.rejected(sh.v.receipt));
      void load();
    } catch (e) {
      closeSheet();
      if (e instanceof ApiError) void load();
      else toast(TEXT.ownerOffline);
    }
  }

  async function press(k: string) {
    if (!sheet || busy.current || lockedNow) return;
    if (k === "Hapus") return void (setPin(pin.slice(0, -1)), setErr(""));
    if (k === "Kosongkan") return void (setPin(""), setErr(""));
    if (pin.length >= 4) return;
    const next = pin + k;
    setPin(next);
    setErr("");
    if (next.length < 4) return;
    busy.current = true;
    try {
      await submit(next, sheet);
    } finally {
      busy.current = false;
    }
  }

  if (!report) return <div data-screen="owner" className="min-h-0 flex-1" />;
  const t = totals(report, period);
  const max = Math.max(1, ...report.outlets.map((o) => o[period].omzet));
  const openId = open === undefined ? report.outlets[0]?.id : open;
  const toggle = (on: boolean) => `flex-1 h-11 rounded-[9px] text-center font-semibold ${on ? "bg-accent text-white" : "bg-transparent text-ink"}`;

  const pend = pendingCount(report);

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
    <div data-screen="owner" className="box-border flex h-full flex-col gap-4 overflow-auto bg-line-faint px-4 py-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[13px] text-muted">Semua gerai · {formatDateLabel(new Date(), timeZone)}</div>
          <div className="font-display text-[22px] font-bold">Ringkasan bisnis</div>
        </div>
        <div role="status" aria-label={online ? "Online" : "Offline"} className={`flex h-11 items-center gap-2 rounded-[22px] px-3.5 text-sm font-semibold ${online ? "bg-[#DCEFE8] text-[#0B5B42]" : "bg-[#FBEBD0] text-[#7A4300]"}`}>
          <span className={`h-2.5 w-2.5 rounded-full ${online ? "bg-[#0B6E4F]" : "bg-[#B45309]"}`} />
          {online ? "Online" : "Offline"}
        </div>
      </div>
      {ps === "default" && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-2.5">
          <span className="text-sm font-medium">{PUSH_TEXT.prompt}</span>
          <button onClick={() => void enablePush(apiFor(db)).then(setPs)} className="h-11 shrink-0 rounded-[10px] bg-accent px-4 text-center font-bold text-white">
            {PUSH_TEXT.enable}
          </button>
        </div>
      )}
      {ps === "denied" && <div className="rounded-xl bg-warn-soft px-4 py-3 text-sm font-medium text-warn">{PUSH_TEXT.blocked}</div>}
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
        <div className="flex items-center justify-between">
          <div className="font-bold">{VOID_TEXT.title}</div>
          <span className={`num box-border flex h-6 min-w-6 items-center justify-center rounded-xl px-1.5 text-[13px] font-bold ${pend ? "bg-danger text-white" : "bg-[#E3E8E5] text-ink"}`}>{pend}</span>
        </div>
        {report.voids.length === 0 && <div className="rounded-xl border border-line bg-white p-4 text-sm text-muted">{VOID_TEXT.none}</div>}
        {report.voids.map((v) => {
          const status = voidStatus(v);
          return (
            <div key={v.id} className="flex flex-col gap-2 rounded-xl border border-line bg-white px-4 py-3.5">
              <div className="flex justify-between gap-3">
                <span className="font-semibold">{voidHead(v)}</span>
                <span className={`num font-bold ${v.status === "approved" ? "line-through" : ""}`}>{formatRupiah(v.total)}</span>
              </div>
              <div className="num text-[13px] text-muted">{voidMeta(v)}</div>
              <div className="break-words text-sm">{v.items}</div>
              <div className="break-words text-sm">
                <span className="text-muted">{VOID_TEXT.reasonLabel}</span>
                {v.reason}
              </div>
              {!status ? (
                <div className="flex gap-2">
                  <button onClick={() => openSheet(v, "approve")} className="h-12 flex-1 rounded-[10px] bg-accent text-center font-bold text-white">
                    {VOID_TEXT.approve}
                  </button>
                  <button onClick={() => openSheet(v, "reject")} className="h-12 flex-1 rounded-[10px] border border-control bg-white text-center font-semibold">
                    {VOID_TEXT.reject}
                  </button>
                </div>
              ) : (
                <span className={`self-start rounded-md px-2 py-[3px] text-xs font-semibold ${v.status === "approved" ? "bg-danger-soft text-danger" : "bg-[#E3E8E5] text-ink"}`}>{status}</span>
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
      {sheet && (
        <div className="absolute inset-0 flex flex-col justify-end">
          <button aria-label="Tutup" onClick={closeSheet} className="absolute inset-0 bg-[rgba(27,36,33,.5)]" />
          <div role="dialog" aria-label="PIN pemilik" className="relative flex flex-col items-center gap-2.5 rounded-t-2xl bg-white px-4 pb-6 pt-5">
            <div className="text-center font-display text-xl font-bold">{VOID_TEXT.sheetTitle}</div>
            <div className="text-center text-sm text-muted">{VOID_TEXT.sheetInfo(sheet.decision, sheet.v)}</div>
            <div className="mt-1">
              <PinDots length={pin.length} />
            </div>
            <div className="min-h-[18px] text-center text-[13px] font-semibold text-danger">{lockedNow ? TEXT.lockedIn(lockUntil - tick) : err}</div>
            <PinPad fluid onKey={press} disabled={lockedNow} />
            <button onClick={closeSheet} className="h-12 w-full rounded-[10px] border border-control text-center font-semibold">
              {VOID_TEXT.cancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
