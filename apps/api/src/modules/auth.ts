import { randomBytes } from "node:crypto";
import { verify as argonVerify } from "@node-rs/argon2";
import { verifyPin } from "@laci/shared";
import { hashPinSecret } from "../lib/pinSecret";
import { withTenant, type SqlRunner } from "../db/sql";
import { sha256 } from "../provisioning";
import type { DeviceContext } from "./devices";

export const MAX_FAILED = 5;
export const LOCK_MINUTES = 5;
/** Token bukti PIN: berlaku 30 menit sejak pemakaian terakhir, paling lama 8 jam sejak diterbitkan. */
export const TOKEN_IDLE_MINUTES = 30;
export const TOKEN_MAX_HOURS = 8;

export interface AuthUser {
  id: string;
  name: string;
  role: "owner" | "manager" | "cashier";
}

export type PinResult = { ok: true; token: string; user: AuthUser; expiresAt: number } | { ok: false; reason: "unknown_user" } | { ok: false; reason: "bad_pin"; triesLeft: number } | { ok: false; reason: "locked"; retryAfterSec: number };

/**
 * Verifikasi PIN di server dan terbitkan token bukti. Lima salah berturut-turut mengunci pengguna 5 menit (di server, jadi
 * tidak bisa dihindari dengan mengganti perangkat); pemilik membuka kunci lewat `pin_unlocked_at`. Pemeriksaan kunci
 * dilakukan sebelum hash dihitung. Baris pengguna dikunci selama pemeriksaan agar tebakan paralel tidak melewati batas.
 */
export async function verifyUserPin(db: SqlRunner, ctx: DeviceContext, userId: string, pin: string): Promise<PinResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId) || !/^\d{4}$/.test(pin)) return { ok: false, reason: "unknown_user" };
  return withTenant(db, ctx.tenantId, async (tx) => {
    const u = (
      await tx.query<{ id: string; name: string; role: AuthUser["role"]; pin_salt: string; pin_hash: string; pin_secret: string | null; pin_failed_count: number; locked: boolean; retry: number | null }>(
        `SELECT u.id, u.name, u.role, u.pin_salt, u.pin_hash, u.pin_secret, u.pin_failed_count,
                (u.locked_until IS NOT NULL AND u.locked_until > now() AND (u.pin_unlocked_at IS NULL OR u.pin_unlocked_at < u.locked_until - interval '${LOCK_MINUTES} minutes')) AS locked,
                ceil(extract(epoch FROM (u.locked_until - now())))::int AS retry
           FROM users u JOIN user_outlets uo ON uo.user_id = u.id AND uo.outlet_id = $2
          WHERE u.id = $1 AND u.active FOR UPDATE OF u`,
        [userId, ctx.outletId],
      )
    ).rows[0];
    if (!u) return { ok: false, reason: "unknown_user" } as const;
    if (u.locked) return { ok: false, reason: "locked", retryAfterSec: Math.max(1, u.retry ?? LOCK_MINUTES * 60) } as const;

    let good: boolean;
    if (u.pin_secret) good = await argonVerify(u.pin_secret, pin).catch(() => false);
    else {
      // Pengguna lama: periksa hash PBKDF2, lalu simpan argon2id agar verifikasi server tidak bergantung pada hash perangkat.
      good = await verifyPin(pin, u.pin_salt, u.pin_hash);
      if (good) await tx.query("UPDATE users SET pin_secret = $2 WHERE id = $1", [u.id, await hashPinSecret(pin)]);
    }
    if (!good) {
      const failed = u.pin_failed_count + 1;
      if (failed >= MAX_FAILED) {
        await tx.query(`UPDATE users SET pin_failed_count = 0, locked_until = now() + interval '${LOCK_MINUTES} minutes' WHERE id = $1`, [u.id]);
        return { ok: false, reason: "locked", retryAfterSec: LOCK_MINUTES * 60 } as const;
      }
      await tx.query("UPDATE users SET pin_failed_count = $2 WHERE id = $1", [u.id, failed]);
      return { ok: false, reason: "bad_pin", triesLeft: MAX_FAILED - failed } as const;
    }
    await tx.query("UPDATE users SET pin_failed_count = 0, locked_until = NULL WHERE id = $1", [u.id]);

    const token = randomBytes(32).toString("base64url");
    await tx.query("DELETE FROM auth_tokens WHERE expires_at < now() OR created_at < now() - interval '1 day'");
    const r = await tx.query<{ exp: number }>(
      `INSERT INTO auth_tokens (token_hash, tenant_id, user_id, device_id, expires_at) VALUES ($1,$2,$3,$4, now() + interval '${TOKEN_IDLE_MINUTES} minutes')
       RETURNING (extract(epoch FROM expires_at) * 1000)::float8 AS exp`,
      [sha256(token), ctx.tenantId, u.id, ctx.deviceId],
    );
    return { ok: true, token, user: { id: u.id, name: u.name, role: u.role }, expiresAt: Math.round(Number(r.rows[0]!.exp)) } as const;
  });
}

/**
 * Pengguna pemilik token, atau null bila token tidak ada, kedaluwarsa, milik perangkat lain, atau penggunanya sudah nonaktif.
 * Peran dibaca dari basis data saat ini (bukan dari isi token). Pemakaian yang sah memperpanjang masa berlaku (paling lama 8 jam).
 */
export async function authenticateUser(db: SqlRunner, ctx: DeviceContext, token: string | undefined): Promise<AuthUser | null> {
  if (!token) return null;
  return withTenant(db, ctx.tenantId, async (tx) => {
    const r = await tx.query<AuthUser>(
      `UPDATE auth_tokens t SET expires_at = LEAST(now() + interval '${TOKEN_IDLE_MINUTES} minutes', t.created_at + interval '${TOKEN_MAX_HOURS} hours')
         FROM users u
        WHERE t.token_hash = $1 AND t.device_id = $2 AND t.expires_at > now() AND t.created_at > now() - interval '${TOKEN_MAX_HOURS} hours'
          AND u.id = t.user_id AND u.active
       RETURNING u.id, u.name, u.role`,
      [sha256(token), ctx.deviceId],
    );
    return r.rows[0] ?? null;
  });
}

export async function revokeToken(db: SqlRunner, ctx: DeviceContext, token: string | undefined): Promise<void> {
  if (!token) return;
  await withTenant(db, ctx.tenantId, (tx) => tx.query("DELETE FROM auth_tokens WHERE token_hash = $1 AND device_id = $2", [sha256(token), ctx.deviceId]));
}
