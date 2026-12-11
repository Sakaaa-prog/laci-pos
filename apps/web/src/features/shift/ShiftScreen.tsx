import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { businessDate, cashDiff, formatClock, formatRupiah, type UserSnapshot } from "@laci/shared";
import { db, type ShiftRow } from "../../db/schema";
import { useSession } from "../../app/session";
import { useToast } from "../../ui/Toast";
import { kickSync } from "../../sync/runner";
import { scheduleLabel } from "../login/auth";
import { addCashMovement, closeShift, openShift, summarizeShift } from "./shift";

const card = "flex flex-col rounded-xl border border-line bg-white";
const h2 = "font-display text-xl font-bold";
const input = "box-border rounded-[10px] border border-control px-3 text-ink";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted">{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}

const BUBBLES = [
  { key: "qris", label: "QRIS", bg: "#DDEBF5" },
  { key: "debit", label: "Debit", bg: "#E6E3F2" },
  { key: "transfer", label: "Transfer", bg: "#E3EFD9" },
] as const;

const DIFF_STYLE = { ok: "bg-accent-soft text-accent-ink", short: "bg-danger-soft text-danger", over: "bg-warn-soft text-warn" } as const;

/** Layar Shift (Main.dc.html): kasir melihat ringkasan kas, kas masuk/keluar, tutup shift atau formulir buka shift; pemilik melihat daftar shift. */
export function ShiftScreen({ user, registerId, myShift, otherShift, timeZone }: { user: UserSnapshot; registerId: string | null; myShift: ShiftRow | undefined; otherShift: ShiftRow | undefined; timeZone: string }) {
  if (user.role !== "cashier") return <OwnerShifts timeZone={timeZone} />;
  if (!myShift) return <OpenForm user={user} registerId={registerId} otherShift={otherShift} />;
  return <ActiveShift user={user} shift={myShift} timeZone={timeZone} />;
}

function OpenForm({ user, registerId, otherShift }: { user: UserSnapshot; registerId: string | null; otherShift: ShiftRow | undefined }) {
  const { go } = useSession();
  const toast = useToast();
  const [modal, setModal] = useState("200000"); // nilai awal dari desain
  const blocked = !!otherShift;
  return (
    <div className="flex min-h-0 flex-1 items-start gap-5 overflow-auto p-6">
      <section className={`${card} w-[480px] gap-3 p-6`}>
        <div className="font-display text-[22px] font-bold">Buka shift</div>
        <div className="text-sm text-muted">
          Kasir {user.name} · Jadwal {scheduleLabel(user)}. Hitung kas awal di laci sebelum membuka shift.
        </div>
        {blocked && <div className="rounded-[10px] bg-warn-soft px-3.5 py-3 text-sm font-semibold text-warn">Shift {otherShift.userName} masih berjalan. Satu laci hanya dapat memiliki satu shift aktif; shift sebelumnya harus ditutup lebih dulu.</div>}
        <label htmlFor="modal" className="text-sm font-semibold">
          Modal awal laci
        </label>
        <input id="modal" inputMode="numeric" placeholder="Jumlah (Rp)" value={modal} onChange={(e) => setModal(e.target.value.replace(/\D/g, ""))} className="box-border h-[52px] rounded-[10px] border border-control px-4 text-xl text-ink" />
        <button
          disabled={blocked || modal === "" || !registerId}
          onClick={async () => {
            await openShift(db, user, registerId!, parseInt(modal, 10) || 0);
            kickSync();
            go("jual");
            toast("Shift dibuka. Selamat bertugas.");
          }}
          className="h-[52px] rounded-xl bg-accent font-bold text-white"
        >
          Buka shift
        </button>
      </section>
    </div>
  );
}

function ActiveShift({ user, shift, timeZone }: { user: UserSnapshot; shift: ShiftRow; timeZone: string }) {
  const { signOut } = useSession();
  const toast = useToast();
  const [amt, setAmt] = useState("");
  const [why, setWhy] = useState("");
  const [counted, setCounted] = useState("");
  const data = useLiveQuery(() => summarizeShift(db, shift), [shift.id]);
  if (!data) return null;
  const { summary: s, movements } = data;
  const countedN = parseInt(counted, 10) || 0;
  const d = cashDiff(countedN, s.expected);

  const cash = async (direction: "in" | "out") => {
    const amount = parseInt(amt, 10) || 0;
    if (amount <= 0) return toast("Isi jumlah rupiah terlebih dahulu.");
    await addCashMovement(db, { shift, user, direction, amount, note: why });
    kickSync();
    setAmt("");
    setWhy("");
  };

  return (
    <div className="flex min-h-0 flex-1 items-start gap-5 overflow-auto p-6">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <section className={`${card} gap-2.5 p-[22px]`}>
          <div className={h2}>Ringkasan kas tunai</div>
          <Row label="Modal awal" value={formatRupiah(s.modal)} />
          <Row label="Penjualan tunai" value={formatRupiah(s.tunai)} />
          <Row label="Kas masuk" value={formatRupiah(s.cashIn)} />
          <Row label="Kas keluar" value={formatRupiah(s.cashOut)} />
          <div className="flex items-baseline justify-between border-t border-line-soft pt-2.5">
            <span className="font-semibold">Saldo akhir kas</span>
            <span className="num font-display text-[26px] font-bold">{formatRupiah(s.expected)}</span>
          </div>
        </section>
        <section className={`${card} gap-3 p-[22px]`}>
          <div className={h2}>Pembayaran non-tunai</div>
          <div className="grid grid-cols-3 gap-3">
            {BUBBLES.map((b) => (
              <div key={b.key} className="flex flex-col gap-0.5 rounded-2xl px-4 py-3.5" style={{ background: b.bg }}>
                <span className="text-[13px] font-semibold">{b.label}</span>
                <span className="num font-display text-[22px] font-bold">{formatRupiah(s.nonTunai[b.key].amount)}</span>
                <span className="num text-[13px] text-muted">{s.nonTunai[b.key].count} transaksi</span>
              </div>
            ))}
          </div>
          <div className="flex justify-between border-t border-line-soft pt-2.5 text-sm">
            <span className="text-muted">Total non-tunai (dana masuk rekening)</span>
            <span className="num font-semibold">{formatRupiah(s.nonTunaiTotal)}</span>
          </div>
          <div className="flex items-baseline justify-between border-t border-line-soft pt-2.5">
            <span className="font-semibold">Total penjualan shift</span>
            <span className="num font-display text-[22px] font-bold">{formatRupiah(s.sales)}</span>
          </div>
        </section>
      </div>

      <div className="flex w-[400px] flex-none flex-col gap-4">
        <section className={`${card} gap-2.5 p-[22px]`}>
          <div className={h2}>Kas masuk dan keluar</div>
          <div className="flex gap-2.5">
            <input aria-label="Jumlah rupiah" inputMode="numeric" placeholder="Jumlah (Rp)" value={amt} onChange={(e) => setAmt(e.target.value.replace(/\D/g, ""))} className={`${input} h-12 w-[120px]`} />
            <input aria-label="Keterangan" placeholder="Keterangan" value={why} onChange={(e) => setWhy(e.target.value)} className={`${input} h-12 min-w-0 flex-1`} />
          </div>
          <div className="flex gap-2.5">
            <button onClick={() => cash("in")} className="ghost h-11 flex-1 rounded-[10px] border border-control font-semibold">
              Kas masuk
            </button>
            <button onClick={() => cash("out")} className="ghost h-11 flex-1 rounded-[10px] border border-control font-semibold">
              Kas keluar
            </button>
          </div>
          <div className="flex flex-col gap-1.5 border-t border-line-soft pt-2.5">
            {movements.map((g) => (
              <div key={g.id} className="flex justify-between text-sm">
                <span>
                  <span className="num text-muted">{formatClock(new Date(g.at), timeZone)}</span>&nbsp; {g.note}
                </span>
                <span className="num font-semibold">
                  {g.direction === "in" ? "+" : ""}
                  {formatRupiah(g.direction === "in" ? g.amount : -g.amount)}
                </span>
              </div>
            ))}
            {movements.length === 0 && <div className="text-sm text-muted">Belum ada pencatatan kas masuk atau keluar.</div>}
          </div>
        </section>
        <section className={`${card} gap-3 p-[22px]`}>
          <div className={h2}>Tutup shift</div>
          <label htmlFor="hitung" className="text-sm text-muted">
            Masukkan jumlah kas tunai hasil perhitungan fisik.
          </label>
          <input id="hitung" inputMode="numeric" placeholder="Kas fisik (Rp)" value={counted} onChange={(e) => setCounted(e.target.value.replace(/\D/g, ""))} className="box-border h-[52px] rounded-[10px] border border-control px-4 text-xl text-ink" />
          {counted !== "" && <div className={`rounded-[10px] px-3.5 py-3 font-semibold ${DIFF_STYLE[d.kind]}`}>{d.text}</div>}
          <button
            disabled={counted === ""}
            onClick={async () => {
              const text = await closeShift(db, user, shift, countedN);
              kickSync();
              signOut(`Shift ${user.name} ditutup. ${text.replace(/\.$/, "")}. Laporan telah dikirim ke pemilik.`);
            }}
            className="h-[52px] rounded-xl bg-ink font-bold text-white"
          >
            Tutup shift dan kirim laporan
          </button>
        </section>
      </div>
    </div>
  );
}

const COLS = "grid grid-cols-[minmax(0,1.4fr)_70px_70px_110px_minmax(0,1.2fr)_110px] gap-2.5 px-[22px]";

function OwnerShifts({ timeZone }: { timeZone: string }) {
  const rows = useLiveQuery(async () => {
    const today = businessDate(new Date(), timeZone);
    return (await db.shifts.toArray()).filter((s) => businessDate(new Date(s.openedAt), timeZone) === today).sort((a, b) => b.openedAt - a.openedAt);
  }, [timeZone]);
  return (
    <div className="flex min-h-0 flex-1 items-start gap-5 overflow-auto p-6">
      <section className={`${card} min-w-0 flex-1 overflow-hidden`}>
        <div className="px-[22px] pt-5 pb-3">
          <div className={h2}>Daftar shift hari ini</div>
          <div className="text-sm text-muted">Selisih kas dihitung dari kas fisik yang dilaporkan kasir saat menutup shift.</div>
        </div>
        <div className={`${COLS} border-y border-line-soft py-2.5 text-[13px] font-semibold text-muted`}>
          <span>Kasir</span>
          <span>Mulai</span>
          <span>Selesai</span>
          <span className="text-right">Modal awal</span>
          <span>Selisih kas</span>
          <span>Status</span>
        </div>
        {(rows ?? []).map((x) => {
          const closed = x.closedAt != null;
          const d = closed ? (x.countedCash ?? 0) - (x.expectedCash ?? 0) : 0;
          return (
            <div key={x.id} className={`${COLS} items-center border-b border-line-faint py-3`}>
              <span className="font-semibold">{x.userName}</span>
              <span className="num">{formatClock(new Date(x.openedAt), timeZone)}</span>
              <span className="num">{closed ? formatClock(new Date(x.closedAt!), timeZone) : "—"}</span>
              <span className="num text-right">{formatRupiah(x.openingCash)}</span>
              <span className={`font-semibold ${closed && d < 0 ? "text-danger" : ""}`}>{!closed ? "Belum ditutup" : d === 0 ? "Sesuai" : d < 0 ? `Kurang ${formatRupiah(-d)}` : `Lebih ${formatRupiah(d)}`}</span>
              <span className={`justify-self-start rounded-md px-2 py-[3px] text-xs font-semibold ${closed ? "bg-line-soft text-ink" : "bg-accent-soft text-accent-ink"}`}>{closed ? "Ditutup" : "Berjalan"}</span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
