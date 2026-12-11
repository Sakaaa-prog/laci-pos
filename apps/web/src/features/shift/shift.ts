import type { UserSnapshot } from "@laci/shared";
import { formatClock } from "@laci/shared";
import type { LaciDB, ShiftRow } from "../../db/schema";
import { enqueue } from "../../sync/outbox";
import { writeAudit } from "../login/auth";

export const openShifts = (db: LaciDB) => db.shifts.filter((s) => s.closedAt == null).toArray();

/** Buka shift: simpan lokal, antrekan `shift.open`, dan catat audit. Satu shift aktif per laci (laci terikat satu perangkat). */
export async function openShift(db: LaciDB, user: UserSnapshot, registerId: string, openingCash: number, now = Date.now()): Promise<ShiftRow> {
  const existing = await openShifts(db);
  if (existing.some((s) => s.registerId === registerId)) throw new Error("Shift lain masih berjalan di laci ini.");
  const row: ShiftRow = {
    id: crypto.randomUUID(),
    userId: user.id,
    userName: user.name,
    label: user.schedule?.label.split(" ")[0] ?? null,
    registerId,
    openedAt: now,
    closedAt: null,
    openingCash,
  };
  await db.transaction("rw", [db.shifts, db.outbox], async () => {
    await db.shifts.add(row);
    await enqueue(db, "shift.open", { shiftId: row.id, registerId, cashierId: user.id, cashierName: user.name, label: row.label, openedAt: now, openingCash });
  });
  await writeAudit(db, user, "shift_open", { modal: openingCash }, now);
  return row;
}

/** Teks bilah atas, mis. "Kasir: Dimas Pratama · Shift Pagi sejak 07:30". */
export function cashierShiftLine(user: Pick<UserSnapshot, "name">, shift: ShiftRow | undefined, timeZone: string): string {
  if (!shift) return `Kasir: ${user.name} · Shift belum dibuka`;
  return `Kasir: ${user.name} · Shift ${shift.label ?? ""}${shift.label ? " " : ""}sejak ${formatClock(new Date(shift.openedAt), timeZone)}`;
}
