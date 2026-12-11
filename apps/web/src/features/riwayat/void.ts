import { formatRupiah, verifyPin, type UserSnapshot } from "@laci/shared";
import type { LaciDB, TxRow, VoidRequestRow } from "../../db/schema";
import { ApiError, type Api } from "../../sync/api";
import { enqueue } from "../../sync/outbox";
import { kickSync } from "../../sync/runner";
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
  kickSync(); // kirim segera agar pemilik melihatnya tanpa menunggu putaran sinkron berikutnya
  return "sent";
}

export type DecideResult = "done" | "gone" | "offline" | "expired";

/**
 * Keputusan pemilik/manajer: hanya online dan membawa bukti PIN yang diverifikasi server (bukan lewat antrean offline).
 * Setelah server menerima, status lokal dan baris audit yang sama (ID dari klien) ditulis ke Dexie. Menyetujui mengubah
 * status transaksi menjadi void; menolak mengaktifkan kembali tombol void. Transaksi tidak pernah dihapus.
 */
export async function decideVoid(db: LaciDB, api: Api, req: VoidRequestRow, tx: TxRow, label: string, decision: "approve" | "reject"): Promise<DecideResult> {
  const cur = await db.voidRequests.get(req.id);
  if (!cur || cur.status !== "pending") return "gone";
  let res;
  try {
    res = await api.voidDecide({ requestId: req.id, decision, auditId: crypto.randomUUID(), receipt: label });
  } catch (e) {
    return e instanceof ApiError && e.status === 401 ? "expired" : e instanceof ApiError && e.status === 404 ? "gone" : "offline";
  }
  await db.transaction("rw", [db.voidRequests, db.transactions, db.audit], async () => {
    await db.voidRequests.update(req.id, { status: res.status === "pending" ? "pending" : res.status, decidedByName: res.decidedByName ?? undefined, decidedAt: res.decidedAt ?? undefined });
    if (res.status === "approved") await db.transactions.update(tx.id, { status: "void" });
    if (res.audit) await db.audit.put(res.audit);
  });
  return res.applied ? "done" : "gone";
}
