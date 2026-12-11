import { z } from "zod";

/** Langganan Web Push dari peramban (hasil `PushSubscription.toJSON()`). Alamat divalidasi lagi di server. */
export const pushSubscribeRequestSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});
export type PushSubscribeRequest = z.infer<typeof pushSubscribeRequestSchema>;

export const pushKeyResponseSchema = z.object({ publicKey: z.string().min(20) });
export type PushKeyResponse = z.infer<typeof pushKeyResponseSchema>;

/** Isi notifikasi void baru (teks disetujui pemilik produk, ARCHITECTURE 9.3). Sengaja tanpa nominal, nama kasir, atau aksi. */
export const VOID_PUSH_TITLE = "Void baru menunggu persetujuan";
export const voidPushBody = (outlet: string, pending: number) => `${outlet}: ${pending} permintaan menunggu.`;
