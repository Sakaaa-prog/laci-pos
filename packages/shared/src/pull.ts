import { z } from "zod";
import { saleItemSchema } from "./mutations";

const id = z.string().uuid();
const ms = z.number();
const int = z.number().int();

/** Aksi audit yang dikenali klien; baris lain (versi lebih baru) diabaikan saat ditarik. */
export const PULLED_AUDIT_ACTIONS = ["login", "login_outside_schedule", "logout", "shift_open", "shift_close", "cash_in", "cash_out", "void_request", "void_approve", "void_reject", "menu_create", "menu_update", "menu_delete", "user_create", "user_update", "pin_unlock", "settings_update", "recovery_code_create", "recovery_code_regenerate", "owner_pin_recover", "owner_pin_reset_provider", "sale_review"] as const;

/**
 * Perubahan fakta dari server untuk satu gerai sejak kursor: transaksi (termasuk status void), permintaan dan keputusan void,
 * shift, kas masuk/keluar, dan audit. Semuanya diterapkan idempoten per ID, jadi tarikan yang tumpang tindih aman.
 */
export const pullResponseSchema = z.object({
  /** Kursor berikutnya (ms, jam server). */
  cursor: ms,
  /** Masih ada data; tarik lagi dari `cursor` tanpa jeda tumpang tindih. */
  more: z.boolean(),
  transactions: z.array(
    z.object({
      id,
      shiftId: id,
      registerId: id,
      receiptNo: int,
      cashierId: id,
      cashierName: z.string(),
      createdAt: ms,
      discountPercent: int,
      subtotal: int,
      discount: int,
      total: int,
      status: z.enum(["completed", "void"]),
      method: z.enum(["tunai", "qris", "debit", "transfer"]),
      reference: z.string().nullable(),
      tendered: int.nullable(),
      items: z.array(saleItemSchema),
    }),
  ),
  voidRequests: z.array(
    z.object({
      id,
      transactionId: id,
      reason: z.string(),
      requestedBy: id,
      requestedByName: z.string(),
      requestedAt: ms,
      status: z.enum(["pending", "approved", "rejected"]),
      decidedBy: id.nullable(),
      decidedByName: z.string().nullable(),
      decidedAt: ms.nullable(),
    }),
  ),
  shifts: z.array(
    z.object({
      id,
      userId: id,
      userName: z.string(),
      label: z.string().nullable(),
      registerId: id,
      openedAt: ms,
      closedAt: ms.nullable(),
      openingCash: int,
      countedCash: int.nullable(),
      expectedCash: int.nullable(),
    }),
  ),
  cashMovements: z.array(z.object({ id, shiftId: id, direction: z.enum(["in", "out"]), amount: int, note: z.string(), at: ms })),
  audit: z.array(z.object({ id, at: ms, actorId: id.nullable(), actorName: z.string(), action: z.string(), meta: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) })),
});
export type PullResponse = z.infer<typeof pullResponseSchema>;

/** Jendela tumpang tindih tarikan berikutnya (ms): komit transaksi server bisa tampak terlambat dibanding jam kursornya. */
export const PULL_OVERLAP_MS = 120_000;
/** Data yang ditarik pertama kali dan dipertahankan di perangkat. */
export const PULL_WINDOW_DAYS = 30;
