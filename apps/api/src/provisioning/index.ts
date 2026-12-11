import { createHash, randomBytes } from "node:crypto";
import { hashPin, randomSalt } from "@laci/shared";
import type { SqlRunner } from "../db/sql";
import { PLAN_LIMITS, type Plan } from "./plans";

/**
 * Provisioning internal (dipakai CLI, bukan layar): tenant, outlet, laci, pengguna, produk, modifier, perangkat.
 * Berjalan sebagai pemilik skema (melewati RLS) dan mencatat setiap perubahan master data di change_log.
 */

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

async function logChange(tx: SqlRunner, tenantId: string, entity: string, entityId: string, op: "upsert" | "delete" = "upsert") {
  const r = await tx.query<{ seq: number }>(
    "INSERT INTO tenant_counters (tenant_id, seq) VALUES ($1, 1) ON CONFLICT (tenant_id) DO UPDATE SET seq = tenant_counters.seq + 1 RETURNING seq",
    [tenantId],
  );
  await tx.query("INSERT INTO change_log (tenant_id, seq, entity, entity_id, op) VALUES ($1, $2, $3, $4, $5)", [tenantId, Number(r.rows[0]!.seq), entity, entityId, op]);
}

async function insertOne(tx: SqlRunner, sql: string, params: unknown[]): Promise<string> {
  return (await tx.query<{ id: string }>(sql, params)).rows[0]!.id;
}

export async function createTenant(db: SqlRunner, a: { name: string; plan?: Plan }): Promise<string> {
  return insertOne(db, "INSERT INTO tenants (name, plan) VALUES ($1, $2) RETURNING id", [a.name, a.plan ?? "free"]);
}

export async function createOutlet(db: SqlRunner, a: { tenantId: string; name: string; code: string; timezone?: string; address?: string }) {
  return insertOne(db, "INSERT INTO outlets (tenant_id, name, code, timezone, address) VALUES ($1,$2,$3,$4,$5) RETURNING id", [
    a.tenantId, a.name, a.code, a.timezone ?? "Asia/Jakarta", a.address ?? null,
  ]);
}

export async function createRegister(db: SqlRunner, a: { tenantId: string; outletId: string; name: string; code: string }) {
  return insertOne(db, "INSERT INTO registers (tenant_id, outlet_id, name, code) VALUES ($1,$2,$3,$4) RETURNING id", [a.tenantId, a.outletId, a.name, a.code]);
}

export interface NewUser {
  tenantId: string;
  name: string;
  role: "owner" | "manager" | "cashier";
  pin: string;
  outletIds: string[];
  schedule?: { label: string; startMinute: number; endMinute: number };
}

export async function createUser(db: SqlRunner, a: NewUser): Promise<string> {
  if (!/^\d{4}$/.test(a.pin)) throw new Error("PIN harus 4 digit angka.");
  const salt = randomSalt();
  const hash = await hashPin(a.pin, salt);
  return db.transaction(async (tx) => {
    const id = await insertOne(tx, "INSERT INTO users (tenant_id, name, role, pin_salt, pin_hash) VALUES ($1,$2,$3,$4,$5) RETURNING id", [a.tenantId, a.name, a.role, salt, hash]);
    for (const o of a.outletIds) await tx.query("INSERT INTO user_outlets (tenant_id, user_id, outlet_id) VALUES ($1,$2,$3)", [a.tenantId, id, o]);
    if (a.schedule) {
      await tx.query("INSERT INTO work_schedules (tenant_id, user_id, label, start_minute, end_minute) VALUES ($1,$2,$3,$4,$5)", [
        a.tenantId, id, a.schedule.label, a.schedule.startMinute, a.schedule.endMinute,
      ]);
    }
    await logChange(tx, a.tenantId, "user", id);
    return id;
  });
}

export async function createCategory(db: SqlRunner, a: { tenantId: string; name: string; sort?: number }) {
  return db.transaction(async (tx) => {
    const id = await insertOne(tx, "INSERT INTO categories (tenant_id, name, sort) VALUES ($1,$2,$3) RETURNING id", [a.tenantId, a.name, a.sort ?? 0]);
    await logChange(tx, a.tenantId, "category", id);
    return id;
  });
}

export interface NewProduct {
  tenantId: string;
  categoryId: string;
  name: string;
  price: number;
  cost?: number;
  barcode?: string;
  sku?: string;
  sort?: number;
  modifierGroupIds?: string[];
}

export async function createProduct(db: SqlRunner, a: NewProduct): Promise<string> {
  return db.transaction(async (tx) => {
    const plan = (await tx.query<{ plan: Plan }>("SELECT plan FROM tenants WHERE id = $1", [a.tenantId])).rows[0]?.plan;
    if (!plan) throw new Error("Tenant tidak ditemukan.");
    const n = Number((await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM products WHERE tenant_id = $1 AND active", [a.tenantId])).rows[0]!.n);
    if (n >= PLAN_LIMITS[plan].products) throw new Error(`Batas paket tercapai: maksimal ${PLAN_LIMITS[plan].products} produk.`);
    const id = await insertOne(tx, "INSERT INTO products (tenant_id, category_id, name, price, cost, barcode, sku, sort) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id", [
      a.tenantId, a.categoryId, a.name, a.price, a.cost ?? 0, a.barcode ?? null, a.sku ?? null, a.sort ?? 0,
    ]);
    for (const g of a.modifierGroupIds ?? []) await tx.query("INSERT INTO product_modifier_groups (tenant_id, product_id, group_id) VALUES ($1,$2,$3)", [a.tenantId, id, g]);
    await logChange(tx, a.tenantId, "product", id);
    return id;
  });
}

export async function createModifierGroup(
  db: SqlRunner,
  a: { tenantId: string; name: string; selection: "single" | "multi"; required?: boolean; sort?: number; options: { name: string; priceDelta?: number; isDefault?: boolean }[] },
) {
  return db.transaction(async (tx) => {
    const id = await insertOne(tx, "INSERT INTO modifier_groups (tenant_id, name, selection, required, sort) VALUES ($1,$2,$3,$4,$5) RETURNING id", [
      a.tenantId, a.name, a.selection, a.required ?? false, a.sort ?? 0,
    ]);
    let i = 0;
    for (const o of a.options) {
      const oid = await insertOne(tx, "INSERT INTO modifier_options (tenant_id, group_id, name, price_delta, is_default, sort) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [
        a.tenantId, id, o.name, o.priceDelta ?? 0, o.isDefault ?? false, i++,
      ]);
      await logChange(tx, a.tenantId, "modifier_option", oid);
    }
    await logChange(tx, a.tenantId, "modifier_group", id);
    return id;
  });
}

/** Buat perangkat tertunda dan tautan aktivasi sekali pakai. Token hanya dikembalikan di sini; yang disimpan hash-nya. */
export async function linkDevice(
  db: SqlRunner,
  a: { tenantId: string; outletId: string; kind: "register" | "owner"; registerId?: string; name: string; ttlMinutes?: number },
): Promise<{ deviceId: string; token: string; expiresAt: Date }> {
  return db.transaction(async (tx) => {
    const plan = (await tx.query<{ plan: Plan }>("SELECT plan FROM tenants WHERE id = $1", [a.tenantId])).rows[0]?.plan;
    if (!plan) throw new Error("Tenant tidak ditemukan.");
    if (a.kind === "register") {
      if (!a.registerId) throw new Error("Perangkat laci wajib terikat ke satu laci.");
      const n = Number(
        (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM devices WHERE tenant_id = $1 AND outlet_id = $2 AND kind = 'register' AND revoked_at IS NULL", [a.tenantId, a.outletId])).rows[0]!.n,
      );
      if (n >= PLAN_LIMITS[plan].registerDevicesPerOutlet) throw new Error(`Batas paket tercapai: maksimal ${PLAN_LIMITS[plan].registerDevicesPerOutlet} perangkat laci per outlet.`);
    }
    const deviceId = await insertOne(tx, "INSERT INTO devices (tenant_id, outlet_id, kind, register_id, name) VALUES ($1,$2,$3,$4,$5) RETURNING id", [
      a.tenantId, a.outletId, a.kind, a.kind === "register" ? a.registerId : null, a.name,
    ]);
    const token = randomBytes(24).toString("base64url");
    const expiresAt = new Date(Date.now() + (a.ttlMinutes ?? 30) * 60_000);
    await tx.query("INSERT INTO device_activations (tenant_id, device_id, token_hash, expires_at) VALUES ($1,$2,$3,$4)", [a.tenantId, deviceId, sha256(token), expiresAt]);
    return { deviceId, token, expiresAt };
  });
}

export async function revokeDevice(db: SqlRunner, deviceId: string): Promise<void> {
  await db.query("UPDATE devices SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL", [deviceId]);
}

export async function unlockPin(db: SqlRunner, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const r = await tx.query<{ tenant_id: string }>("UPDATE users SET pin_unlocked_at = now() WHERE id = $1 RETURNING tenant_id", [userId]);
    if (!r.rows[0]) throw new Error("Pengguna tidak ditemukan.");
    await logChange(tx, r.rows[0].tenant_id, "user", userId);
  });
}

const MIN = (h: number, m = 0) => h * 60 + m;

/** Data contoh "Kedai Pelita" dari docs/design/Main.dc.html. PIN contoh: Dimas 1111, Rina 2222, Pemilik 9999 (hanya untuk pengembangan). */
export async function seedKedaiPelita(db: SqlRunner) {
  const tenantId = await createTenant(db, { name: "Kedai Pelita", plan: "free" });
  const outletId = await createOutlet(db, { tenantId, name: "Kedai Pelita", code: "PLT", timezone: "Asia/Makassar" });
  const registerId = await createRegister(db, { tenantId, outletId, name: "Laci 1", code: "L1" });
  const users = {
    dimas: await createUser(db, { tenantId, name: "Dimas Pratama", role: "cashier", pin: "1111", outletIds: [outletId], schedule: { label: "Pagi 07:00–15:00", startMinute: MIN(7), endMinute: MIN(15) } }),
    rina: await createUser(db, { tenantId, name: "Rina Lestari", role: "cashier", pin: "2222", outletIds: [outletId], schedule: { label: "Siang 15:00–23:00", startMinute: MIN(15), endMinute: MIN(23) } }),
    hendra: await createUser(db, { tenantId, name: "Hendra Wijaya", role: "owner", pin: "9999", outletIds: [outletId] }),
  };
  const cat: Record<string, string> = {};
  for (const [i, name] of ["Kopi", "Non-kopi", "Makanan", "Camilan"].entries()) cat[name] = await createCategory(db, { tenantId, name, sort: i });
  const ukuran = await createModifierGroup(db, { tenantId, name: "Ukuran", selection: "single", required: true, sort: 0, options: [{ name: "Reguler", isDefault: true }, { name: "Besar", priceDelta: 4000 }] });
  const gula = await createModifierGroup(db, { tenantId, name: "Gula", selection: "single", required: true, sort: 1, options: [{ name: "Normal", isDefault: true }, { name: "Kurang" }, { name: "Tanpa" }] });
  const tambahan = await createModifierGroup(db, { tenantId, name: "Tambahan", selection: "multi", sort: 2, options: [{ name: "Shot tambahan", priceDelta: 5000 }, { name: "Susu oat", priceDelta: 6000 }] });
  const mods = [ukuran, gula, tambahan];
  const P: [string, number, number, string, boolean][] = [
    ["Kopi Susu", 22000, 8000, "Kopi", true], ["Americano", 18000, 5000, "Kopi", true], ["Latte", 26000, 9500, "Kopi", true], ["Cappuccino", 26000, 9500, "Kopi", true],
    ["Matcha Latte", 28000, 12000, "Non-kopi", true], ["Teh Tarik", 15000, 4500, "Non-kopi", true], ["Es Teh Manis", 8000, 2000, "Non-kopi", false], ["Air Mineral", 5000, 2500, "Non-kopi", false],
    ["Croissant", 20000, 9000, "Makanan", false], ["Roti Bakar Cokelat", 17000, 6500, "Makanan", false], ["Nasi Goreng", 28000, 11000, "Makanan", false], ["Mie Goreng", 25000, 9500, "Makanan", false],
    ["Pisang Goreng", 12000, 4000, "Camilan", false], ["Kentang Goreng", 15000, 5000, "Camilan", false],
  ];
  const products: Record<string, string> = {};
  for (const [i, [name, price, cost, c, hasMods]] of P.entries()) {
    products[name] = await createProduct(db, { tenantId, categoryId: cat[c]!, name, price, cost, sort: i, modifierGroupIds: hasMods ? mods : [] });
  }
  return { tenantId, outletId, registerId, users, categories: cat, products };
}
