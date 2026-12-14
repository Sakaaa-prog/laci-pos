import { randomUUID } from "node:crypto";
import { MENU_PHOTO_MAX_BYTES, menuChanges, menuDeleteInputSchema, menuDeleteResponseSchema, menuInputSchema, menuListSchema, menuSaveResponseSchema, type MenuDeleteResponse, type MenuInput, type MenuList, type MenuSaveResponse, type MenuState } from "@laci/shared";
import { withTenant, type SqlRunner } from "../db/sql";
import type { ObjectStorage } from "../storage/objectStorage";
import type { AuthUser } from "./auth";
import type { DeviceContext } from "./devices";

/** Galat yang dipetakan ke status HTTP oleh rute. */
export class MenuError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 413 | 415,
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

type Row = Record<string, unknown>;

const mediaUrl = (key: unknown) => (key ? `/media/${String(key)}` : null);

const ITEM_SQL = `SELECT p.id, p.name, p.category_id, c.name AS category, p.price, p.active, p.photo_key,
    EXISTS (SELECT 1 FROM product_modifier_groups m WHERE m.product_id = p.id) AS has_mod,
    NOT EXISTS (SELECT 1 FROM transaction_items t WHERE t.product_id = p.id) AS deletable
  FROM products p JOIN categories c ON c.id = p.category_id`;

const toItem = (r: Row) => ({ id: r.id, name: r.name, categoryId: r.category_id, category: r.category, price: Number(r.price), active: r.active, hasModifiers: r.has_mod, photoUrl: mediaUrl(r.photo_key), deletable: Boolean(r.deletable) });

export async function listMenu(db: SqlRunner, ctx: DeviceContext, user: AuthUser): Promise<MenuList> {
  if (user.role !== "owner") throw new MenuError(403, "forbidden");
  return withTenant(db, ctx.tenantId, async (tx) => {
    const categories = (await tx.query<Row>("SELECT id, name, sort FROM categories ORDER BY sort, name")).rows;
    const items = (await tx.query<Row>(`${ITEM_SQL} ORDER BY p.sort, p.name`)).rows;
    return menuListSchema.parse({ categories: categories.map((c) => ({ id: c.id, name: c.name, sort: Number(c.sort) })), items: items.map(toItem) });
  });
}

export interface PhotoUpload {
  bytes: Uint8Array;
}

/** Jenis gambar dari byte awal (bukan dari nama berkas atau header klien): JPG atau PNG. */
export function sniffImage(b: Uint8Array): { ext: "jpg" | "png"; type: string } | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return { ext: "png", type: "image/png" };
  return null;
}

/**
 * Simpan menu (tambah atau ubah) oleh pemilik: produk, tautan pilihan, foto, jurnal perubahan, dan audit dalam satu
 * transaksi basis data. Harga lama di transaksi lama tidak berubah karena `transaction_items` menyalin harga.
 */
export async function saveMenu(db: SqlRunner, storage: ObjectStorage, ctx: DeviceContext, user: AuthUser, rawInput: unknown, photo: PhotoUpload | null): Promise<MenuSaveResponse> {
  // Hanya pemilik; pengguna berasal dari token bukti PIN, bukan dari isi permintaan.
  if (user.role !== "owner") throw new MenuError(403, "forbidden");
  const parsed = menuInputSchema.safeParse(rawInput);
  if (!parsed.success) throw new MenuError(400, "invalid");
  const input: MenuInput = parsed.data;

  let image: ReturnType<typeof sniffImage> = null;
  if (photo) {
    if (photo.bytes.length > MENU_PHOTO_MAX_BYTES) throw new MenuError(413, "photo_size");
    image = sniffImage(photo.bytes);
    if (!image) throw new MenuError(415, "photo_type");
  }
  const newKey = photo && image ? `${ctx.tenantId}/${randomUUID()}.${image.ext}` : null;
  if (newKey && photo && image) await storage.put(newKey, photo.bytes, image.type);

  let oldKeyToDelete: string | null = null;
  try {
    const result = await withTenant(db, ctx.tenantId, async (tx): Promise<MenuSaveResponse> => {
      const actorName = user.name;
      const cat = (await tx.query<{ name: string }>("SELECT name FROM categories WHERE id = $1", [input.categoryId])).rows[0];
      if (!cat) throw new MenuError(400, "category_not_found");
      const dupe = await tx.query("SELECT 1 FROM products WHERE lower(name) = lower($1) AND id <> $2", [input.name, input.id]);
      if (dupe.rows.length) throw new MenuError(409, "name_taken");

      const existing = (await tx.query<Row>(`${ITEM_SQL} WHERE p.id = $1`, [input.id])).rows[0];
      const before: MenuState | null = existing ? { name: String(existing.name), price: Number(existing.price), category: String(existing.category), active: Boolean(existing.active), hasModifiers: Boolean(existing.has_mod), photo: existing.photo_key ? String(existing.photo_key) : null } : null;

      const photoKey = newKey ?? (input.removePhoto ? null : before?.photo ?? null);
      if (before?.photo && before.photo !== photoKey) oldKeyToDelete = before.photo;

      if (before) {
        await tx.query("UPDATE products SET name = $2, price = $3, category_id = $4, active = $5, photo_key = $6, updated_at = now() WHERE id = $1", [input.id, input.name, input.price, input.categoryId, input.active, photoKey]);
      } else {
        const sort = Number((await tx.query<{ s: number }>("SELECT COALESCE(max(sort), -1) + 1 AS s FROM products")).rows[0]!.s);
        await tx.query("INSERT INTO products (id, tenant_id, category_id, name, price, active, sort, photo_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [input.id, ctx.tenantId, input.categoryId, input.name, input.price, input.active, sort, photoKey]);
      }
      // Pilihan ukuran, gula, dan tambahan: Ya = semua grup pilihan tenant, Tidak = tanpa grup.
      await tx.query("DELETE FROM product_modifier_groups WHERE product_id = $1", [input.id]);
      if (input.hasModifiers) await tx.query("INSERT INTO product_modifier_groups (tenant_id, product_id, group_id) SELECT $1, $2, id FROM modifier_groups", [ctx.tenantId, input.id]);

      const seq = Number((await tx.query<{ seq: number }>("INSERT INTO tenant_counters (tenant_id, seq) VALUES ($1, 1) ON CONFLICT (tenant_id) DO UPDATE SET seq = tenant_counters.seq + 1 RETURNING seq", [ctx.tenantId])).rows[0]!.seq);
      await tx.query("INSERT INTO change_log (tenant_id, seq, entity, entity_id, op) VALUES ($1,$2,'product',$3,'upsert')", [ctx.tenantId, seq, input.id]);

      const after: MenuState = { name: input.name, price: input.price, category: cat.name, active: input.active, hasModifiers: input.hasModifiers, photo: photoKey };
      const action = before ? ("menu_update" as const) : ("menu_create" as const);
      const meta = before ? { name: before.name, changes: menuChanges(before, after).join(", ") } : { name: input.name, price: input.price, category: cat.name };
      const at = Date.now();
      // Baris audit dengan ID dari klien: pengiriman ulang permintaan yang sama tidak menggandakan baris.
      await tx.query("INSERT INTO audit_log (id, tenant_id, actor_id, actor_name, action, meta, at, device_id) VALUES ($1,$2,$3,$4,$5,$6,to_timestamp($7 / 1000.0),$8) ON CONFLICT (id) DO NOTHING", [input.auditId, ctx.tenantId, user.id, actorName, action, JSON.stringify(meta), at, ctx.deviceId]);

      const item = (await tx.query<Row>(`${ITEM_SQL} WHERE p.id = $1`, [input.id])).rows[0]!;
      return menuSaveResponseSchema.parse({ item: toItem(item), audit: { id: input.auditId, at, actorId: user.id, actorName, action, meta } });
    });
    if (oldKeyToDelete) await storage.delete(oldKeyToDelete).catch(() => undefined);
    return result;
  } catch (e) {
    if (newKey) await storage.delete(newKey).catch(() => undefined); // transaksi gagal: jangan tinggalkan foto yatim
    throw e;
  }
}

/**
 * Hapus menu oleh pemilik. Hanya menu yang belum pernah terjual: yang sudah pernah terjual ditolak (`menu_sold`) dan cukup dinonaktifkan,
 * supaya laporan dan struk lama tetap konsisten. Produk, tautan pilihan, jurnal perubahan (op delete), dan audit dalam satu transaksi.
 */
export async function deleteMenu(db: SqlRunner, storage: ObjectStorage, ctx: DeviceContext, user: AuthUser, id: string, rawInput: unknown): Promise<MenuDeleteResponse> {
  if (user.role !== "owner") throw new MenuError(403, "forbidden");
  const parsed = menuDeleteInputSchema.safeParse(rawInput);
  if (!parsed.success || !/^[0-9a-f-]{36}$/i.test(id)) throw new MenuError(400, "invalid");
  const { auditId } = parsed.data;

  let photoToDelete: string | null = null;
  const result = await withTenant(db, ctx.tenantId, async (tx): Promise<MenuDeleteResponse> => {
    const row = (await tx.query<Row>(`${ITEM_SQL} WHERE p.id = $1 FOR UPDATE OF p`, [id])).rows[0];
    if (!row) throw new MenuError(404, "not_found");
    if (!row.deletable) throw new MenuError(409, "menu_sold");

    await tx.query("DELETE FROM product_modifier_groups WHERE product_id = $1", [id]);
    await tx.query("DELETE FROM products WHERE id = $1", [id]);
    if (row.photo_key) photoToDelete = String(row.photo_key);

    const seq = Number((await tx.query<{ seq: number }>("INSERT INTO tenant_counters (tenant_id, seq) VALUES ($1, 1) ON CONFLICT (tenant_id) DO UPDATE SET seq = tenant_counters.seq + 1 RETURNING seq", [ctx.tenantId])).rows[0]!.seq);
    await tx.query("INSERT INTO change_log (tenant_id, seq, entity, entity_id, op) VALUES ($1,$2,'product',$3,'delete')", [ctx.tenantId, seq, id]);

    const meta = { name: String(row.name), price: Number(row.price), category: String(row.category) };
    const at = Date.now();
    await tx.query("INSERT INTO audit_log (id, tenant_id, actor_id, actor_name, action, meta, at, device_id) VALUES ($1,$2,$3,$4,'menu_delete',$5,to_timestamp($6 / 1000.0),$7) ON CONFLICT (id) DO NOTHING", [auditId, ctx.tenantId, user.id, user.name, JSON.stringify(meta), at, ctx.deviceId]);
    return menuDeleteResponseSchema.parse({ id, audit: { id: auditId, at, actorId: user.id, actorName: user.name, action: "menu_delete", meta } });
  });
  if (photoToDelete) await storage.delete(photoToDelete).catch(() => undefined);
  return result;
}
