import { z } from "zod";

const id = z.string().uuid();

/** Header bukti PIN: token berumur pendek hasil verifikasi PIN di server. */
export const AUTH_HEADER = "X-Laci-Auth";

export const pinLoginRequestSchema = z.object({ userId: id, pin: z.string().regex(/^\d{4}$/) });
export const pinLoginResponseSchema = z.object({
  token: z.string(),
  /** Batas berlaku saat ini (ms); diperpanjang tiap token dipakai. */
  expiresAt: z.number(),
  user: z.object({ id, name: z.string(), role: z.enum(["owner", "manager", "cashier"]) }),
});
export type PinLoginResponse = z.infer<typeof pinLoginResponseSchema>;

/** Keputusan void oleh pemilik/manajer: hanya online, wajib membawa bukti PIN. */
export const voidDecideRequestSchema = z.object({
  requestId: id,
  decision: z.enum(["approve", "reject"]),
  /** ID baris audit, dibuat di klien agar baris yang sama ditulis lokal tanpa ganda. */
  auditId: id,
  /** Label struk untuk teks audit ("#1031"). */
  receipt: z.string().min(1).max(40),
});
export type VoidDecideRequest = z.infer<typeof voidDecideRequestSchema>;

export const voidDecideResponseSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]),
  decidedByName: z.string().nullable(),
  decidedAt: z.number().nullable(),
  /** false bila permintaan sudah diputuskan sebelumnya (keputusan ganda tidak berefek). */
  applied: z.boolean(),
  audit: z
    .object({ id, at: z.number(), actorId: id, actorName: z.string(), action: z.enum(["void_approve", "void_reject"]), meta: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) })
    .nullable(),
});
export type VoidDecideResponse = z.infer<typeof voidDecideResponseSchema>;
