import { z } from "zod";

const id = z.string().uuid();
const rupiah = z.number().int();

const modifierSchema = z.object({ groupName: z.string(), optionName: z.string(), priceDelta: rupiah });
export const saleItemSchema = z.object({
  id,
  productId: id.nullable(),
  name: z.string(),
  detail: z.string(),
  unitPrice: rupiah,
  qty: z.number().int().positive(),
  lineTotal: rupiah,
  modifiers: z.array(modifierSchema),
});

export type SaleItem = z.infer<typeof saleItemSchema>;

export const salePayloadSchema = z.object({
  id,
  shiftId: id,
  registerId: id,
  receiptNo: z.number().int().positive(),
  cashierId: id,
  cashierName: z.string(),
  createdAt: z.number(),
  discountPercent: z.number().int().min(0).max(100),
  subtotal: rupiah,
  discount: rupiah,
  total: rupiah,
  items: z.array(saleItemSchema).min(1),
  payment: z.object({
    method: z.enum(["tunai", "qris", "debit", "transfer"]),
    amount: rupiah,
    tendered: rupiah.nullable(),
    reference: z.string().nullable(),
    /** Tidak dipakai lagi (penyedia QRIS dinonaktifkan); tetap diterima agar antrean lama berjalan. */
    providerRef: z.string().nullable().optional(),
    /** Kasir yang menekan "Dana QRIS telah diterima". Kosong pada mutasi lama: server memakai kasir transaksi. */
    confirmedBy: z.object({ id, name: z.string() }).nullable().optional(),
  }),
});
export type SalePayload = z.infer<typeof salePayloadSchema>;

export const shiftOpenPayloadSchema = z.object({
  shiftId: id,
  registerId: id,
  cashierId: id,
  cashierName: z.string(),
  label: z.string().nullable(),
  openedAt: z.number(),
  openingCash: rupiah.min(0),
});
export type ShiftOpenPayload = z.infer<typeof shiftOpenPayloadSchema>;

export const cashMovementPayloadSchema = z.object({
  id,
  shiftId: id,
  registerId: id,
  direction: z.enum(["in", "out"]),
  amount: rupiah.min(1),
  note: z.string(),
  at: z.number(),
});
export type CashMovementPayload = z.infer<typeof cashMovementPayloadSchema>;

export const shiftClosePayloadSchema = z.object({
  shiftId: id,
  registerId: id,
  closedAt: z.number(),
  countedCash: rupiah.min(0),
  /** Saldo seharusnya menurut perangkat; server menghitung ulang dan menyimpan hitungannya sendiri. */
  expectedCash: z.number().int(),
});
export type ShiftClosePayload = z.infer<typeof shiftClosePayloadSchema>;

export const voidRequestPayloadSchema = z.object({
  id,
  transactionId: id,
  reason: z.string().trim().min(1),
  requestedBy: id,
  requestedByName: z.string(),
  at: z.number(),
});
export type VoidRequestPayload = z.infer<typeof voidRequestPayloadSchema>;

export const voidDecidePayloadSchema = z.object({
  requestId: id,
  decision: z.enum(["approve", "reject"]),
  decidedBy: id,
  decidedByName: z.string(),
  at: z.number(),
});
export type VoidDecidePayload = z.infer<typeof voidDecidePayloadSchema>;

export const auditPayloadSchema = z.object({
  id,
  actorId: id,
  actorName: z.string(),
  action: z.string(),
  meta: z.record(z.string(), z.union([z.string(), z.number(), z.null()])).default({}),
  at: z.number(),
});
export type AuditPayload = z.infer<typeof auditPayloadSchema>;

export const MUTATION_SCHEMA_VERSION = 1;

/** Amplop mutasi. Isi `payload` divalidasi menurut `type` di server. */
export const mutationEnvelopeSchema = z.object({
  id,
  seq: z.number().int().nonnegative(),
  type: z.string(),
  clientTs: z.number(),
  schemaVersion: z.number().int(),
  payload: z.unknown(),
});
export type MutationEnvelope = z.infer<typeof mutationEnvelopeSchema>;

export const pushRequestSchema = z.object({ mutations: z.array(mutationEnvelopeSchema).max(100) });
export const pushResultSchema = z.object({
  results: z.array(z.object({ id, status: z.enum(["applied", "duplicate", "rejected"]), reason: z.string().optional() })),
});
export type PushResult = z.infer<typeof pushResultSchema>["results"][number];

