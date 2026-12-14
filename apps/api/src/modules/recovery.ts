import { randomBytes, randomUUID } from "node:crypto";
import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";
import { RECOVERY_ALPHABET, RECOVERY_CODE_LENGTH, RECOVERY_LOCK_MINUTES, RECOVERY_MAX_FAILED, checkRecoveryPin, formatRecoveryCode, hashPin, normalizeRecoveryCode, randomSalt, recoverRequestSchema, type RecoveryCreateResponse, type RecoveryStatus } from "@laci/shared";
import { withTenant, type SqlRunner } from "../db/sql";
import { ARGON_OPTIONS, hashPinSecret } from "../lib/pinSecret";
import type { AuthUser } from "./auth";
import type { DeviceContext } from "./devices";

/** Galat yang dipetakan ke status HTTP oleh rute. Pesan hanya kode: tidak pernah memuat kode pemulihan atau PIN. */
export class RecoveryError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 423,
    readonly code: "invalid" | "forbidden" | "no_code" | "bad_code" | "locked" | "pin_length" | "pin_mismatch" | "pin_weak",
    readonly extra: { triesLeft?: number; retryAfterSec?: number } = {},
  ) {
    super(code);
  }
}

/** Kode acak 12 karakter dari CSPRNG, berformat XXXX-XXXX-XXXX. Alfabet 32 karakter membagi 256 sehingga tidak bias. */
export function generateRecoveryCode(): string {
  const bytes = randomBytes(RECOVERY_CODE_LENGTH);
  let c = "";
  for (const b of bytes) c += RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length];
  return formatRecoveryCode(c);
}

const hashCode = (normalized: string) => argonHash(normalized, ARGON_OPTIONS);

interface AuditCtx {
  actorId: string | null;
  actorName: string;
  deviceId: string | null;
}
async function audit(tx: SqlRunner, tenantId: string, who: AuditCtx, action: string) {
  // Hanya peristiwa; kode pemulihan dan PIN tidak pernah masuk meta.
  await tx.query("INSERT INTO audit_log (id, tenant_id, actor_id, actor_name, action, meta, at, device_id) VALUES ($1,$2,$3,$4,$5,'{}', now(), $6)", [randomUUID(), tenantId, who.actorId, who.actorName, action, who.deviceId]);
}

/**
 * Buat kode pemulihan baru untuk satu pemilik (menimpa yang lama). Kode dikembalikan sekali ini saja; yang disimpan hanya hash.
 * Dipakai rute pemilik dan CLI penyedia (pembuatan tenant).
 */
export async function issueRecoveryCode(db: SqlRunner, tenantId: string, owner: { id: string; name: string }, who: AuditCtx): Promise<RecoveryCreateResponse> {
  const code = generateRecoveryCode();
  const codeHash = await hashCode(normalizeRecoveryCode(code)!);
  return withTenant(db, tenantId, async (tx) => {
    const had = (await tx.query("SELECT 1 FROM owner_recovery_codes WHERE user_id = $1", [owner.id])).rows.length > 0;
    const row = (
      await tx.query<{ at: number }>(
        `INSERT INTO owner_recovery_codes (user_id, tenant_id, code_hash, created_at) VALUES ($1,$2,$3, now())
         ON CONFLICT (user_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, created_at = now()
         RETURNING (extract(epoch FROM created_at) * 1000)::float8 AS at`,
        [owner.id, tenantId, codeHash],
      )
    ).rows[0]!;
    await tx.query("DELETE FROM recovery_lockouts WHERE tenant_id = $1", [tenantId]); // kode baru: hitungan percobaan mulai dari nol
    await audit(tx, tenantId, who, had ? "recovery_code_regenerate" : "recovery_code_create");
    return { code, createdAt: Math.round(Number(row.at)) };
  });
}

export async function createRecoveryCode(db: SqlRunner, ctx: DeviceContext, actor: AuthUser): Promise<RecoveryCreateResponse> {
  if (actor.role !== "owner") throw new RecoveryError(403, "forbidden");
  return issueRecoveryCode(db, ctx.tenantId, actor, { actorId: actor.id, actorName: actor.name, deviceId: ctx.deviceId });
}

export async function recoveryStatus(db: SqlRunner, ctx: DeviceContext, actor: AuthUser): Promise<RecoveryStatus> {
  if (actor.role !== "owner") throw new RecoveryError(403, "forbidden");
  return withTenant(db, ctx.tenantId, async (tx) => {
    const r = (await tx.query<{ at: number }>("SELECT (extract(epoch FROM created_at) * 1000)::float8 AS at FROM owner_recovery_codes WHERE user_id = $1", [actor.id])).rows[0];
    return { createdAt: r ? Math.round(Number(r.at)) : null };
  });
}

/**
 * Pulihkan PIN pemilik dengan kode (tanpa login, lewat perangkat gerai yang sah). Urutan pemeriksaan mengikuti desain: kunci,
 * kode ada, kode cocok (salah dihitung per tenant; 5 salah mengunci 15 menit menurut jam server), lalu PIN baru (tidak dihitung).
 * Sukses dalam satu transaksi: PIN diganti (argon2id + PBKDF2), kode dibatalkan, hitungan dan kunci direset, semua token pemilik dicabut.
 */
export async function recoverOwnerPin(db: SqlRunner, ctx: DeviceContext, raw: unknown): Promise<{ ok: true }> {
  const parsed = recoverRequestSchema.safeParse(raw);
  if (!parsed.success) throw new RecoveryError(400, "invalid");
  const { code, pin, pin2 } = parsed.data;
  const normalized = normalizeRecoveryCode(code);
  // PIN baru dihitung di luar transaksi (argon2 lambat) hanya bila valid; validitasnya diperiksa setelah kode, sesuai desain.
  const pinProblem = checkRecoveryPin(pin, pin2);

  return withTenant(db, ctx.tenantId, async (tx) => {
    await tx.query("INSERT INTO recovery_lockouts (tenant_id) VALUES ($1) ON CONFLICT DO NOTHING", [ctx.tenantId]);
    const lock = (
      await tx.query<{ failed_count: number; locked: boolean; retry: number | null }>(
        "SELECT failed_count, (locked_until IS NOT NULL AND locked_until > now()) AS locked, ceil(extract(epoch FROM (locked_until - now())))::int AS retry FROM recovery_lockouts WHERE tenant_id = $1 FOR UPDATE",
        [ctx.tenantId],
      )
    ).rows[0]!;
    if (lock.locked) throw new RecoveryError(423, "locked", { retryAfterSec: Math.max(1, lock.retry ?? RECOVERY_LOCK_MINUTES * 60) });

    const codes = (await tx.query<{ user_id: string; code_hash: string; name: string }>("SELECT c.user_id, c.code_hash, u.name FROM owner_recovery_codes c JOIN users u ON u.id = c.user_id WHERE u.active AND u.role = 'owner'")).rows;
    if (!codes.length) throw new RecoveryError(400, "no_code");

    let owner: { user_id: string; name: string } | null = null;
    if (normalized) for (const c of codes) if (await argonVerify(c.code_hash, normalized).catch(() => false)) owner = c;
    if (!owner) {
      const failed = (lock.failed_count ?? 0) + 1;
      if (failed >= RECOVERY_MAX_FAILED) {
        await tx.query(`UPDATE recovery_lockouts SET failed_count = 0, locked_until = now() + interval '${RECOVERY_LOCK_MINUTES} minutes' WHERE tenant_id = $1`, [ctx.tenantId]);
        // Perubahan harus tetap tersimpan: kembalikan hasil lewat nilai, bukan lewat lemparan yang membatalkan transaksi.
        return { locked: true } as const;
      }
      await tx.query("UPDATE recovery_lockouts SET failed_count = $2 WHERE tenant_id = $1", [ctx.tenantId, failed]);
      return { bad: RECOVERY_MAX_FAILED - failed } as const;
    }
    if (pinProblem) throw new RecoveryError(400, pinProblem);

    const salt = randomSalt();
    await tx.query("UPDATE users SET pin_salt = $2, pin_hash = $3, pin_secret = $4, pin_failed_count = 0, locked_until = NULL, pin_unlocked_at = now() WHERE id = $1", [owner.user_id, salt, await hashPin(pin, salt), await hashPinSecret(pin)]);
    await tx.query("DELETE FROM owner_recovery_codes WHERE user_id = $1", [owner.user_id]);
    await tx.query("DELETE FROM recovery_lockouts WHERE tenant_id = $1", [ctx.tenantId]);
    await tx.query("DELETE FROM auth_tokens WHERE user_id = $1", [owner.user_id]);
    await audit(tx, ctx.tenantId, { actorId: owner.user_id, actorName: owner.name, deviceId: ctx.deviceId }, "owner_pin_recover");
    return { ok: true } as const;
  }).then((r) => {
    if ("locked" in r) throw new RecoveryError(423, "locked", { retryAfterSec: RECOVERY_LOCK_MINUTES * 60 });
    if ("bad" in r) throw new RecoveryError(401, "bad_code", { triesLeft: r.bad });
    return r;
  });
}
