import { useLiveQuery } from "dexie-react-hooks";
import { formatClock } from "@laci/shared";
import { db, type AuditRow } from "../../db/schema";
import { auditLines } from "./audit";

const NO_ROWS: AuditRow[] = [];

/** Layar Log audit pemilik (Main.dc.html): hari ini, terbaru di atas, hanya-baca. */
export function AuditScreen({ timeZone }: { timeZone: string }) {
  const rows = useLiveQuery(() => db.audit.toArray(), [], NO_ROWS);
  const lines = auditLines(rows, timeZone);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5 p-6">
      <div>
        <div className="font-display text-[22px] font-bold">Log audit</div>
        <div className="text-sm text-muted">Login, shift, kas, perubahan menu, pengguna, dan pengaturan gerai, serta pembatalan transaksi tercatat permanen dan tidak dapat diubah.</div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-line bg-white">
        {lines.map((a) => (
          <div key={a.id} className="grid grid-cols-[64px_160px_minmax(0,1fr)] gap-3 border-b border-line-faint px-5 py-3 text-sm">
            <span className="num text-muted">{formatClock(new Date(a.time), timeZone)}</span>
            <span className="font-semibold">{a.who}</span>
            <span>{a.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
