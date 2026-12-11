import { randomUUID } from "node:crypto";
import { hashPin, isWeakPin, randomSalt, scheduleFromInput, userChanges, userSaveRequestSchema, userSaveResponseSchema, type UserSaveResponse } from "@laci/shared";
import { withTenant, type SqlRunner } from "../db/sql";
import { hashPinSecret } from "../lib/pinSecret";
import type { AuthUser } from "./auth";
import type { DeviceContext } from "./devices";

/** Galat yang dipetakan ke status HTTP oleh rute; `code` dipetakan klien ke teks desain. */
export class UserError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409,
    readonly code: string,
  ) {
    super(code);
  }
}

type Row = Record<string, unknown>;

/** Baris pengguna seperti di snapshot: hash PBKDF2 hanya untuk kasir (login offline); `pin_secret` (argon2id) tidak pernah keluar. */
async function loadUser(tx: SqlRunner, id: string) {
  const u = (
    await tx.query<Row>(
      `SELECT u.id, u.name, u.role, u.pin_salt, u.pin_hash, u.active, (extract(epoch from u.pin_unlocked_at) * 1000)::float8 AS pin_unlocked_ms, s.label, s.start_minute, s.end_minute
         FROM users u LEFT JOIN work_schedules s ON s.user_id = u.id WHERE u.id = $1`,
      [id],
    )
  ).rows[0];
  if (!u) throw new UserError(404, "not_found");
  return {
    id: u.id as string,
    name: u.name as string,
    role: u.role as "owner" | "manager" | "cashier",
    pinSalt: u.role === "cashier" ? (u.pin_salt as string) : "",
    pinHash: u.role === "cashier" ? (u.pin_hash as string) : "",
    active: u.active as boolean,
    pinUnlockedAt: u.pin_unlocked_ms == null ? null : Math.round(Number(u.pin_unlocked_ms)),
    schedule: u.label == null ? null : { label: u.label as string, startMinute: Number(u.start_minute), endMinute: Number(u.end_minute) },
  };
}

async function logChange(tx: SqlRunner, tenantId: string, id: string) {
  const seq = Number((await tx.query<{ seq: number }>("INSERT INTO tenant_counters (tenant_id, seq) VALUES ($1, 1) ON CONFLICT (tenant_id) DO UPDATE SET seq = tenant_counters.seq + 1 RETURNING seq", [tenantId])).rows[0]!.seq);
  await tx.query("INSERT INTO change_log (tenant_id, seq, entity, entity_id, op) VALUES ($1,$2,'user',$3,'upsert')", [tenantId, seq, id]);
}

async function writeAudit(tx: SqlRunner, ctx: DeviceContext, actor: AuthUser, action: "user_create" | "user_update" | "pin_unlock", meta: Record<string, string | number | null>) {
  const id = randomUUID();
  const at = Date.now();
  // Meta tidak pernah memuat PIN.
  await tx.query("INSERT INTO audit_log (id, tenant_id, actor_id, actor_name, action, meta, at, device_id) VALUES ($1,$2,$3,$4,$5,$6,to_timestamp($7 / 1000.0),$8)", [id, ctx.tenantId, actor.id, actor.name, action, JSON.stringify(meta), at, ctx.deviceId]);
  return { id, at, actorId: actor.id, actorName: actor.name, action, meta };
}

const requireOwner = (actor: AuthUser) => {
  if (actor.role !== "owner") throw new UserError(403, "forbidden");
};

function parse(raw: unknown) {
  const p = userSaveRequestSchema.safeParse(raw);
  if (!p.success) throw new UserError(400, "invalid");
  return p.data;
}

/** Periksa PIN baru: 4 digit angka dan bukan PIN lemah. */
function checkPin(pin: string) {
  if (!/^\d{4}$/.test(pin)) throw new UserError(400, "pin_length");
  if (isWeakPin(pin)) throw new UserError(400, "pin_weak");
}

async function pinColumns(pin: string) {
  const salt = randomSalt();
  return { salt, hash: await hashPin(pin, salt), secret: await hashPinSecret(pin) };
}

/**
 * Tambah kasir oleh pemilik (bukti PIN pemilik wajib). PIN di-hash argon2id dan PBKDF2 di server; PIN tidak disimpan, dicatat,
 * atau dikirim balik. Pengguna baru masuk ke gerai perangkat pemilik dan sampai ke perangkat lain lewat snapshot.
 */
export async function createCashier(db: SqlRunner, ctx: DeviceContext, actor: AuthUser, raw: unknown): Promise<UserSaveResponse> {
  requireOwner(actor);
  const body = parse(raw);
  const name = body.name.trim();
  if (!name) throw new UserError(400, "name_required");
  const sch = body.schedule ? scheduleFromInput(body.schedule) : null;
  if (!sch) throw new UserError(400, "invalid");
  if (typeof sch === "string") throw new UserError(400, sch);
  checkPin(body.pin ?? "");
  const pin = await pinColumns(body.pin!);
  return withTenant(db, ctx.tenantId, async (tx) => {
    if ((await tx.query("SELECT 1 FROM users WHERE lower(name) = lower($1)", [name])).rows.length) throw new UserError(409, "name_taken");
    const id = (await tx.query<{ id: string }>("INSERT INTO users (tenant_id, name, role, pin_salt, pin_hash, pin_secret) VALUES ($1,$2,'cashier',$3,$4,$5) RETURNING id", [ctx.tenantId, name, pin.salt, pin.hash, pin.secret])).rows[0]!.id;
    await tx.query("INSERT INTO user_outlets (tenant_id, user_id, outlet_id) VALUES ($1,$2,$3)", [ctx.tenantId, id, ctx.outletId]);
    await tx.query("INSERT INTO work_schedules (tenant_id, user_id, label, start_minute, end_minute) VALUES ($1,$2,$3,$4,$5)", [ctx.tenantId, id, sch.label, sch.startMinute, sch.endMinute]);
    await logChange(tx, ctx.tenantId, id);
    const audit = await writeAudit(tx, ctx, actor, "user_create", { name, role: "Kasir", schedule: sch.label });
    return userSaveResponseSchema.parse({ user: await loadUser(tx, id), audit });
  });
}

/**
 * Ubah pengguna: nama, jadwal (kasir), PIN (hanya bila dikirim; pemilik juga boleh mengatur ulang PIN-nya), dan status aktif.
 * Pengguna tidak dihapus. Kasir tidak dapat dinonaktifkan selama shiftnya berjalan; pemilik tidak dapat dinonaktifkan.
 */
export async function updateUser(db: SqlRunner, ctx: DeviceContext, actor: AuthUser, id: string, raw: unknown): Promise<UserSaveResponse> {
  requireOwner(actor);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new UserError(404, "not_found");
  const body = parse(raw);
  const name = body.name.trim();
  if (!name) throw new UserError(400, "name_required");
  const resetPin = body.pin !== undefined;
  if (resetPin) checkPin(body.pin!);
  const pin = resetPin ? await pinColumns(body.pin!) : null;
  return withTenant(db, ctx.tenantId, async (tx) => {
    const before = await loadUser(tx, id);
    const isOwner = before.role === "owner";
    let sch = null as ReturnType<typeof scheduleFromInput> | null;
    if (!isOwner) {
      if (!body.schedule) throw new UserError(400, "invalid");
      sch = scheduleFromInput(body.schedule);
      if (typeof sch === "string") throw new UserError(400, sch);
    }
    const active = isOwner ? true : (body.active ?? before.active);
    if (isOwner && body.active === false) throw new UserError(400, "owner_always_active");
    if ((await tx.query("SELECT 1 FROM users WHERE lower(name) = lower($1) AND id <> $2", [name, id])).rows.length) throw new UserError(409, "name_taken");
    if (before.active && !active && (await tx.query("SELECT 1 FROM shifts WHERE cashier_id = $1 AND closed_at IS NULL", [id])).rows.length) throw new UserError(409, "shift_open");

    await tx.query("UPDATE users SET name = $2, active = $3 WHERE id = $1", [id, name, active]);
    if (pin) await tx.query("UPDATE users SET pin_salt = $2, pin_hash = $3, pin_secret = $4, pin_failed_count = 0, locked_until = NULL WHERE id = $1", [id, pin.salt, pin.hash, pin.secret]);
    if (sch && typeof sch !== "string") {
      await tx.query(
        "INSERT INTO work_schedules (tenant_id, user_id, label, start_minute, end_minute) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id) DO UPDATE SET label = EXCLUDED.label, start_minute = EXCLUDED.start_minute, end_minute = EXCLUDED.end_minute",
        [ctx.tenantId, id, sch.label, sch.startMinute, sch.endMinute],
      );
    }
    await logChange(tx, ctx.tenantId, id);
    const changes = userChanges({ name: before.name, schedule: before.schedule?.label ?? null, active: before.active }, { name, schedule: sch && typeof sch !== "string" ? sch.label : null, active }, resetPin);
    const audit = await writeAudit(tx, ctx, actor, "user_update", { name: before.name, changes: changes.join(", ") });
    return userSaveResponseSchema.parse({ user: await loadUser(tx, id), audit });
  });
}

/** Buka kunci PIN: perangkat membatalkan kunci lokal yang lebih lama dari `pin_unlocked_at`; kunci server pemilik/manajer ikut dibersihkan. */
export async function unlockUser(db: SqlRunner, ctx: DeviceContext, actor: AuthUser, id: string): Promise<UserSaveResponse> {
  requireOwner(actor);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new UserError(404, "not_found");
  return withTenant(db, ctx.tenantId, async (tx) => {
    const before = await loadUser(tx, id);
    await tx.query("UPDATE users SET pin_unlocked_at = now(), pin_failed_count = 0, locked_until = NULL WHERE id = $1", [id]);
    await logChange(tx, ctx.tenantId, id);
    const audit = await writeAudit(tx, ctx, actor, "pin_unlock", { name: before.name });
    return userSaveResponseSchema.parse({ user: await loadUser(tx, id), audit });
  });
}
