import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { formatClock, formatRupiah } from "@laci/shared";
import { db, type TxRow, type VoidRequestRow } from "../../db/schema";
import { useSession } from "../../app/session";
import { printReceiptWithFallback } from "../../printing/actions";
import { useToast } from "../../ui/Toast";
import { apiFor } from "../../sync/device";
import { TEXT } from "../login/auth";
import { PRINT_FAILED } from "../jual/DoneDialog";
import { receiptLabel } from "../jual/sales";
import { FILTERS, METHOD_LABEL, visibleTransactions, type RiwayatFilter } from "./filter";
import { ItemsCell } from "./ItemsCell";
import { receiptExtras, useStoreSettings } from "../settings/settings";
import { Receipt } from "./Receipt";
import { decideVoid, pendingByTx } from "./void";
import { VoidDialog } from "./VoidDialog";

const NO_ROWS: TxRow[] = [];
const NO_REQS: VoidRequestRow[] = [];

/** Layar Riwayat: transaksi hari ini, filter, dan lihat struk (Main.dc.html). Kasir mengajukan void; pemilik/manajer menyetujui atau menolak. */
export function RiwayatScreen({ timeZone, tenantName, registerCode, registerCount }: { timeZone: string; tenantName: string; registerCode: string; registerCount: number }) {
  const { user } = useSession();
  const toast = useToast();
  const extras = receiptExtras(useStoreSettings());
  const [printed, setPrinted] = useState(false);
  const [filter, setFilter] = useState<RiwayatFilter>("semua");
  const [view, setView] = useState<TxRow | null>(null);
  const [voiding, setVoiding] = useState<TxRow | null>(null);
  const all = useLiveQuery(() => db.transactions.toArray(), [], NO_ROWS);
  const requests = useLiveQuery(() => db.voidRequests.toArray(), [], NO_REQS);
  if (!user) return null;
  const pending = pendingByTx(requests);
  const isOwner = user.role !== "cashier";
  const rows = visibleTransactions(all, user, filter, timeZone, new Date(), new Set(pending.keys()));
  const decide = async (req: VoidRequestRow, t: TxRow, decision: "approve" | "reject") => {
    const r = await decideVoid(db, apiFor(db), req, t, label(t), decision);
    if (r === "offline") return toast(TEXT.ownerOffline); // tindakan pemilik hanya online
    if (r !== "done") return; // sesi berakhir ditangani layar masuk; permintaan yang sudah diputuskan tidak berefek
    toast(decision === "approve" ? `Void ${label(t)} disetujui.` : `Permintaan void ${label(t)} ditolak.`);
  };
  const label = (t: TxRow) => receiptLabel(t.receiptNo, registerCode, registerCount);
  const cols = isOwner ? "grid grid-cols-[96px_56px_108px_minmax(0,1fr)_76px_104px_104px_150px] gap-2.5 px-5" : "grid grid-cols-[96px_56px_108px_minmax(0,1fr)_76px_104px_104px_76px] gap-2.5 px-5";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5 p-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="font-display text-[22px] font-bold">Riwayat transaksi</div>
          <div className="text-sm text-muted">
            {isOwner ? "Seluruh kasir" : `Transaksi atas nama ${user.name}`} · {rows.length} transaksi ditampilkan
          </div>
        </div>
        <div className="flex gap-2">
          {FILTERS.map(([k, text]) => (
            <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)} className={`h-11 rounded-[22px] border px-4 text-sm font-semibold ${filter === k ? "border-accent bg-accent-soft text-accent-ink" : "border-control bg-white text-ink"}`}>
              {text}
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-white">
        <div className={`${cols} border-b border-line-soft py-3 text-[13px] font-semibold text-muted`}>
          <span>No.</span>
          <span>Jam</span>
          <span>Kasir</span>
          <span>Item</span>
          <span>Bayar</span>
          <span className="text-right">Total</span>
          <span>Struk</span>
          <span />
        </div>
        <div tabIndex={0} className="min-h-0 flex-1 overflow-auto">
          {rows.map((t) => {
            const req = pending.get(t.id);
            const isVoid = t.status === "void" || !!req;
            return (
            <div key={t.id} className="border-b border-line-faint">
              <div className={`${cols} min-h-[52px] items-center py-2`}>
                <span className="num font-semibold">{label(t)}</span>
                <span className="num text-muted">{formatClock(new Date(t.createdAt), timeZone)}</span>
                <span className="truncate">{t.cashierName.split(" ")[0]}</span>
                <ItemsCell tx={t} pendingReason={req ? req.reason : null} />
                <span>{METHOD_LABEL[t.method]}</span>
                <span className={`num text-right font-semibold ${t.status === "void" ? "line-through" : ""}`}>{formatRupiah(t.total)}</span>
                <button aria-label="Lihat struk" title="Lihat struk" onClick={() => {
                    setPrinted(false);
                    setView(t);
                  }} className="ghost flex h-11 items-center justify-center rounded-[10px] border border-control">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6" />
                  </svg>
                </button>
                {!isOwner && (
                  <button aria-label="Void transaksi" title="Void transaksi" disabled={isVoid} onClick={() => setVoiding(t)} className="ghost void flex h-11 items-center justify-center rounded-[10px] border border-control">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
                    </svg>
                  </button>
                )}
                {isOwner && (
                  <span className="flex gap-1.5">
                    {req && t.status !== "void" && (
                      <>
                        <button onClick={() => decide(req, t, "approve")} className="h-11 flex-1 rounded-[10px] bg-accent text-[13px] font-semibold text-white">
                          Setujui
                        </button>
                        <button onClick={() => decide(req, t, "reject")} className="ghost h-11 flex-1 rounded-[10px] border border-control text-[13px] font-semibold">
                          Tolak
                        </button>
                      </>
                    )}
                  </span>
                )}
              </div>
            </div>
            );
          })}
          {rows.length === 0 && <div className="p-8 text-center text-muted">Tidak ada transaksi untuk filter ini.</div>}
        </div>
      </div>

      {voiding && <VoidDialog tx={voiding} label={label(voiding)} user={user} onClose={() => setVoiding(null)} />}

      {view && (
        <div className="fixed inset-0 z-40 flex items-center justify-center">
          <button aria-label="Tutup struk" onClick={() => setView(null)} className="absolute inset-0 bg-[rgba(27,36,33,.5)]" />
          <div role="dialog" aria-label="Struk transaksi" className="relative flex max-h-[740px] flex-col items-center gap-2.5">
            <Receipt tx={view} label={label(view)} tenantName={tenantName} timeZone={timeZone} info={extras.info} />
            <div className="flex gap-2.5">
              <button
                onClick={async () => {
                  if ((await printReceiptWithFallback({ tx: view, label: label(view), tenantName, timeZone, ...extras })) === "bluetooth") {
                    setPrinted(true);
                    toast("Struk dikirim ke printer Bluetooth.");
                  } else toast(PRINT_FAILED);
                }}
                className="h-12 rounded-[10px] bg-white px-5 font-semibold"
              >
                {printed ? "Struk dicetak" : "Cetak struk"}
              </button>
              <button onClick={() => setView(null)} className="h-12 rounded-[10px] bg-accent px-6 font-bold text-white">
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
