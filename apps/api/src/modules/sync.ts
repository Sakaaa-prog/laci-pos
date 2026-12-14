import { snapshotSchema, type Snapshot } from "@laci/shared";
import { withTenant, type SqlRunner } from "../db/sql";
import type { DeviceContext } from "./devices";
import { readSettings } from "./settings";

type Row = Record<string, unknown>;

/** Snapshot master data untuk satu perangkat: katalog, pengguna outlet, dan kursor jurnal perubahan. */
export async function buildSnapshot(db: SqlRunner, ctx: DeviceContext): Promise<Snapshot> {
  return withTenant(db, ctx.tenantId, async (tx) => {
    const q = async (sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows;
    const tenant = (await q("SELECT id, name FROM tenants"))[0]!;
    const outlet = (await q("SELECT id, name, timezone, (SELECT count(*)::int FROM registers WHERE outlet_id = outlets.id) AS register_count FROM outlets WHERE id = $1", [ctx.outletId]))[0]!;
    const register = ctx.registerId ? ((await q("SELECT id, name, code, (SELECT COALESCE(max(receipt_no), 0)::int FROM transactions WHERE register_id = registers.id) AS last_receipt_no FROM registers WHERE id = $1", [ctx.registerId]))[0] ?? null) : null;
    const users = await q(
      `SELECT u.id, u.name, u.role, u.pin_salt, u.pin_hash, u.active, (extract(epoch from u.pin_unlocked_at) * 1000)::float8 AS pin_unlocked_ms, s.label, s.start_minute, s.end_minute
         FROM users u JOIN user_outlets uo ON uo.user_id = u.id AND uo.outlet_id = $1
         LEFT JOIN work_schedules s ON s.user_id = u.id
        ORDER BY (u.role = 'owner'), u.name`,
      [ctx.outletId],
    );
    const categories = await q("SELECT id, name, sort FROM categories ORDER BY sort, name");
    const products = await q("SELECT id, category_id, name, price, barcode, sku, sort, photo_key FROM products WHERE active ORDER BY sort, name");
    const groups = await q("SELECT id, name, selection, required, sort FROM modifier_groups ORDER BY sort");
    const options = await q("SELECT id, group_id, name, price_delta, is_default, sort FROM modifier_options ORDER BY sort");
    const pmg = await q("SELECT product_id, group_id FROM product_modifier_groups");
    const serverNow = Math.round(Number((await q("SELECT extract(epoch from now()) * 1000 AS ms"))[0]!.ms));
    const cursor = Number((await q("SELECT COALESCE(max(seq), 0)::int AS seq FROM change_log"))[0]!.seq);
    const n = (v: unknown) => Number(v);
    return snapshotSchema.parse({
      cursor,
      serverNow,
      tenant,
      outlet: { id: outlet.id, name: outlet.name, timezone: outlet.timezone, registerCount: n(outlet.register_count) },
      register: register && { id: register.id, name: register.name, code: register.code, lastReceiptNo: n(register.last_receipt_no) },
      users: users.map((u) => ({
        id: u.id, name: u.name, role: u.role, pinSalt: u.role === "cashier" ? u.pin_salt : "", pinHash: u.role === "cashier" ? u.pin_hash : "", active: u.active, pinUnlockedAt: u.pin_unlocked_ms == null ? null : Math.round(Number(u.pin_unlocked_ms)),
        schedule: u.label == null ? null : { label: u.label, startMinute: n(u.start_minute), endMinute: n(u.end_minute) },
      })),
      categories: categories.map((c) => ({ id: c.id, name: c.name, sort: n(c.sort) })),
      products: products.map((p) => ({ id: p.id, categoryId: p.category_id, name: p.name, price: n(p.price), barcode: p.barcode, sku: p.sku, sort: n(p.sort), photoUrl: p.photo_key ? `/media/${p.photo_key}` : null })),
      modifierGroups: groups.map((g) => ({ id: g.id, name: g.name, selection: g.selection, required: g.required, sort: n(g.sort) })),
      modifierOptions: options.map((o) => ({ id: o.id, groupId: o.group_id, name: o.name, priceDelta: n(o.price_delta), isDefault: o.is_default, sort: n(o.sort) })),
      productModifierGroups: pmg.map((m) => ({ productId: m.product_id, groupId: m.group_id })),
      settings: await readSettings(tx),
    });
  });
}
