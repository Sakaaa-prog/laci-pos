import { z } from "zod";
import { formatRupiah } from "./money";

const id = z.string().uuid();

export const MENU_PHOTO_MAX_BYTES = 2 * 1024 * 1024;

export const menuItemSchema = z.object({
  id,
  name: z.string(),
  categoryId: id,
  category: z.string(),
  price: z.number().int(),
  active: z.boolean(),
  /** "Pilihan ukuran, gula, dan tambahan": Ya = produk terhubung ke semua grup pilihan. */
  hasModifiers: z.boolean(),
  photoUrl: z.string().nullable(),
  /** Menu yang belum pernah terjual boleh dihapus; yang sudah pernah terjual hanya dapat dinonaktifkan. */
  deletable: z.boolean().default(false),
});
export type MenuItem = z.infer<typeof menuItemSchema>;

export const menuListSchema = z.object({
  categories: z.array(z.object({ id, name: z.string(), sort: z.number().int() })),
  items: z.array(menuItemSchema),
});
export type MenuList = z.infer<typeof menuListSchema>;

/** Isi formulir menu. `id` dibuat di klien; menyimpan dua kali dengan id sama tidak membuat menu ganda. */
export const menuInputSchema = z.object({
  id,
  /** ID baris audit, dibuat di klien agar baris yang sama bisa ditulis lokal dan tidak ganda saat ditarik. */
  auditId: id,
  name: z.string().trim().min(1).max(100),
  price: z.number().int().min(1).max(100_000_000),
  categoryId: id,
  hasModifiers: z.boolean(),
  active: z.boolean(),
  removePhoto: z.boolean().default(false),
});
export type MenuInput = z.infer<typeof menuInputSchema>;

export const menuSaveResponseSchema = z.object({
  item: menuItemSchema,
  audit: z.object({
    id,
    at: z.number(),
    actorId: id,
    actorName: z.string(),
    action: z.enum(["menu_create", "menu_update"]),
    meta: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
  }),
});
export type MenuSaveResponse = z.infer<typeof menuSaveResponseSchema>;

/** Hapus menu: hanya `auditId` (dibuat di klien agar pengiriman ulang tidak menggandakan baris audit). */
export const menuDeleteInputSchema = z.object({ auditId: id });
export type MenuDeleteInput = z.infer<typeof menuDeleteInputSchema>;

export const menuDeleteResponseSchema = z.object({
  id,
  audit: z.object({
    id,
    at: z.number(),
    actorId: id,
    actorName: z.string(),
    action: z.literal("menu_delete"),
    meta: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
  }),
});
export type MenuDeleteResponse = z.infer<typeof menuDeleteResponseSchema>;

export interface MenuState {
  name: string;
  price: number;
  category: string;
  active: boolean;
  hasModifiers: boolean;
  photo: string | null;
}

/** Bagian perubahan untuk teks audit, urutan dan kata persis desain ("harga Rp22.000 menjadi Rp24.000"). */
export function menuChanges(before: MenuState, after: MenuState): string[] {
  const parts: string[] = [];
  if (before.name !== after.name) parts.push(`nama ${before.name} menjadi ${after.name}`);
  if (before.price !== after.price) parts.push(`harga ${formatRupiah(before.price)} menjadi ${formatRupiah(after.price)}`);
  if (before.category !== after.category) parts.push(`kategori ${before.category} menjadi ${after.category}`);
  if (before.active !== after.active) parts.push(after.active ? "ditampilkan kembali" : "dinonaktifkan");
  if ((before.photo ?? null) !== (after.photo ?? null)) parts.push("foto diubah");
  if (before.hasModifiers !== after.hasModifiers) parts.push(after.hasModifiers ? "pilihan tambahan diaktifkan" : "pilihan tambahan dimatikan");
  return parts;
}
