import { formatRupiah, verifyPin, type UserSnapshot } from "@laci/shared";
import type { LaciDB, TxRow, VoidRequestRow } from "../../db/schema";
import { enqueue } from "../../sync/outbox";
import { writeAudit } from "../login/auth";

export const VOID_REASONS = ["Salah input", "Pelanggan membatalkan", "Retur barang"] as const;

/** Teks dialog dari desain. */
export const VOID_TEXT = {
  needReason: "Pilih atau tulis alasan terlebih dahulu.",
  badPin: "PIN tidak sesuai. Silakan coba kembali.",
  pinPrompt: "Masukkan PIN untuk mengajukan pembatalan (void) transaksi.",
  info: (total: number) => `Nilai transaksi ${formatRupiah(total)}. Transaksi tidak dihapus; statusnya menjadi Void dan tercatat di log audit.`,
} as const;

/** Permintaan yang masih menunggu, per ID transaksi. */
export function pendingByTx(requests: VoidRequestRow[]): Map<string, VoidRequestRow> {
  return new Map(requests.filter((r) => r.status === "pending").map((r) => [r.transactionId, r]));
}

export type RequestResult = "sent" | "bad_pin" | "no_reason" | "duplicate";

/**
 * Ajukan void. PIN kasir yang sedang masuk diverifikasi di perangkat (bekerja offline). Transaksi tetap aktif
 * sampai pemilik menyetujui. Permintaan ganda (menunggu atau sudah void) tidak berefek.
 */
export async function requestVoid(db: LaciDB, user: UserSnapshot, tx: TxRow, label: string, reason: string, pin: string, now = Date.now()): Promise<RequestResult> {
  const why = reason.trim();
  if (!why) return "no_reason";
  if (!(await verifyPin(pin, user.pinSalt, user.pinHash))) return "bad_pin";
  const id = crypto.randomUUID();
  const added = await db.transaction("rw", [db.voidRequests, db.transactions, db.outbox], async () => {
    const current = await db.transactions.get(tx.id);
    if (!current || current.status === "void") return false;
    if ((await db.voidRequests.where("transactionId").equals(tx.id).toArray()).some((r) => r.status === "pending")) return false;
    await db.voidRequests.add({ id, transactionId: tx.id, reason: why, requestedBy: user.id, requestedByName: user.name, requestedAt: now, status: "pending" });
    await enqueue(db, "void.request", { id, transactionId: tx.id, reason: why, requestedBy: user.id, requestedByName: user.name, at: now });
    return true;
  });
  if (!added) return "duplicate";
  await writeAudit(db, user, "void_request", { receipt: label, reason: why }, now);
  return "sent";
}

/** Keputusan pemilik/manajer. Menyetujui mengubah status transaksi menjadi void; menolak mengaktifkan kembali tombol void. */
export async function decideVoid(db: LaciDB, user: UserSnapshot, req: VoidRequestRow, tx: TxRow, label: string, decision: "approve" | "reject", now = Date.now()): Promise<boolean> {
  const done = await db.transaction("rw", [db.voidRequests, db.transactions, db.outbox], async () => {
    const cur = await db.voidRequests.get(req.id);
    if (!cur || cur.status !== "pending") return false;
    await db.voidRequests.update(req.id, { status: decision === "approve" ? "approved" : "rejected", decidedBy: user.id, decidedByName: user.name, decidedAt: now });
    if (decision === "approve") await db.transactions.update(tx.id, { status: "void" });
    await enqueue(db, "void.decide", { requestId: req.id, decision, decidedBy: user.id, decidedByName: user.name, at: now });
    return true;
  });
  if (!done) return false;
  if (decision === "approve") await writeAudit(db, user, "void_approve", { receipt: label, total: tx.total, reason: req.reason }, now);
  else await writeAudit(db, user, "void_reject", { receipt: label }, now);
  return true;
}
