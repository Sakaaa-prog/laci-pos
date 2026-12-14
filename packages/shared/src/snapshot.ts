import { z } from "zod";
import { storeSettingsSchema } from "./settings";

const id = z.string().uuid();

export const userSnapshotSchema = z.object({
  id,
  name: z.string(),
  role: z.enum(["owner", "manager", "cashier"]),
  pinSalt: z.string(),
  pinHash: z.string(),
  active: z.boolean(),
  /** Waktu (ms) pemilik membuka kunci PIN; null bila belum pernah. */
  pinUnlockedAt: z.number().nullable(),
  schedule: z.object({ label: z.string(), startMinute: z.number().int(), endMinute: z.number().int() }).nullable(),
});

/** Isi snapshot master data yang ditarik perangkat pada aktivasi dan saat online. */
export const snapshotSchema = z.object({
  cursor: z.number().int(),
  /** Jam server (ms epoch) saat snapshot dibuat; perangkat memakainya untuk membandingkan kunci PIN lokal dengan waktu buka kunci dari server. */
  serverNow: z.number().optional(),
  tenant: z.object({ id, name: z.string() }),
  outlet: z.object({ id, name: z.string(), timezone: z.string(), registerCount: z.number().int() }),
  register: z.object({ id, name: z.string(), code: z.string(), lastReceiptNo: z.number().int() }).nullable(),
  users: z.array(userSnapshotSchema),
  categories: z.array(z.object({ id, name: z.string(), sort: z.number().int() })),
  products: z.array(
    z.object({
      id,
      categoryId: id,
      name: z.string(),
      price: z.number().int(),
      barcode: z.string().nullable(),
      sku: z.string().nullable(),
      sort: z.number().int(),
      /** Alamat foto menu (relatif terhadap server API) atau null. */
      photoUrl: z.string().nullable().default(null),
    }),
  ),
  modifierGroups: z.array(z.object({ id, name: z.string(), selection: z.enum(["single", "multi"]), required: z.boolean(), sort: z.number().int() })),
  modifierOptions: z.array(
    z.object({ id, groupId: id, name: z.string(), priceDelta: z.number().int(), isDefault: z.boolean(), sort: z.number().int() }),
  ),
  productModifierGroups: z.array(z.object({ productId: id, groupId: id })),
  /** Pengaturan gerai (identitas struk, rekening, QRIS). Dibawa ke semua perangkat agar kasir offline tetap melihatnya. */
  settings: storeSettingsSchema.optional(),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export type UserSnapshot = z.infer<typeof userSnapshotSchema>;

export const activateRequestSchema = z.object({ token: z.string().min(16) });
export const activateResponseSchema = z.object({
  deviceToken: z.string(),
  device: z.object({ id, kind: z.enum(["register", "owner"]), name: z.string() }),
});
export type ActivateResponse = z.infer<typeof activateResponseSchema>;
