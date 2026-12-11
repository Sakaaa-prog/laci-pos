import { auditText, businessDate } from "@laci/shared";
import type { AuditRow } from "../../db/schema";

export interface AuditLine {
  id: string;
  time: number;
  who: string;
  text: string;
}

/** Peristiwa yang dicatat bersamaan dengan pendahulunya (login lalu di luar jadwal) tampil sesudahnya, jadi di daftar terbalik berada di atasnya. */
const TIE_RANK: Partial<Record<AuditRow["action"], number>> = { login_outside_schedule: 1 };

/** Log audit hari ini (tanggal bisnis gerai), terbaru di atas, dengan teks Indonesia dari templat. */
export function auditLines(rows: AuditRow[], timeZone: string, now = new Date()): AuditLine[] {
  const today = businessDate(now, timeZone);
  return rows
    .filter((r) => businessDate(new Date(r.at), timeZone) === today)
    .sort((a, b) => b.at - a.at || (TIE_RANK[b.action] ?? 0) - (TIE_RANK[a.action] ?? 0))
    .map((r) => ({ id: r.id, time: r.at, who: r.actorName, text: auditText(r.action, r.meta) }));
}
