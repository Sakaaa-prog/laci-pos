import type { UserSnapshot } from "@laci/shared";
import { cashDiff, formatClock, shiftSummary } from "@laci/shared";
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

export interface CashInput {
  shift: ShiftRow;
  user: Pick<UserSnapshot, "id" | "name">;
  direction: "in" | "out";
  amount: number;
  note: string;
  now?: number;
}

/** Catat kas masuk/keluar: lokal, outbox, dan audit. Keterangan kosong memakai "Kas masuk"/"Kas keluar" seperti desain. */
export async function addCashMovement(db: LaciDB, i: CashInput) {
  const at = i.now ?? Date.now();
  const note = i.note.trim() || (i.direction === "in" ? "Kas masuk" : "Kas keluar");
  const id = crypto.randomUUID();
  await db.transaction("rw", [db.cashMovements, db.outbox], async () => {
    await db.cashMovements.add({ id, shiftId: i.shift.id, direction: i.direction, amount: i.amount, note, at });
    await enqueue(db, "cash.movement", { id, shiftId: i.shift.id, registerId: i.shift.registerId, direction: i.direction, amount: i.amount, note, at });
  });
  await writeAudit(db, i.user, i.direction === "in" ? "cash_in" : "cash_out", { amount: i.amount, note }, at);
}

/** Hitung ringkasan shift dari data lokal. */
export async function summarizeShift(db: LaciDB, shift: ShiftRow) {
  const [txs, moves] = await Promise.all([db.transactions.where("shiftId").equals(shift.id).toArray(), db.cashMovements.where("shiftId").equals(shift.id).toArray()]);
  return { summary: shiftSummary(shift.openingCash, txs, moves), movements: moves.sort((a, b) => a.at - b.at) };
}

/** Tutup shift: simpan lokal, antrekan `shift.close`, catat audit. Mengembalikan teks selisih untuk catatan layar masuk. */
export async function closeShift(db: LaciDB, user: Pick<UserSnapshot, "id" | "name">, shift: ShiftRow, counted: number, now = Date.now()): Promise<string> {
  const { summary } = await summarizeShift(db, shift);
  const d = cashDiff(counted, summary.expected);
  await db.transaction("rw", [db.shifts, db.outbox], async () => {
    await db.shifts.update(shift.id, { closedAt: now, countedCash: counted, expectedCash: summary.expected });
    await enqueue(db, "shift.close", { shiftId: shift.id, registerId: shift.registerId, closedAt: now, countedCash: counted, expectedCash: summary.expected });
  });
  await writeAudit(db, user, "shift_close", { counted, expected: summary.expected, diffText: d.text }, now);
  return d.text;
}
