import { randomBytes } from "node:crypto";
import { activateRequestSchema, type ActivateResponse } from "@laci/shared";
import type { SqlRunner } from "../db/sql";
import { sha256 } from "../provisioning";

export interface DeviceContext {
  tenantId: string;
  deviceId: string;
  outletId: string;
  registerId: string | null;
  kind: "register" | "owner";
}

/** Cari perangkat dari token. Berjalan sebagai pemilik skema (tenant belum diketahui); hanya membaca satu baris menurut hash token. */
export async function authenticateDevice(db: SqlRunner, token: string | undefined): Promise<DeviceContext | null> {
  if (!token) return null;
  const r = await db.query<{ id: string; tenant_id: string; outlet_id: string; register_id: string | null; kind: "register" | "owner" }>(
    "SELECT d.id, d.tenant_id, d.outlet_id, d.register_id, d.kind FROM devices d JOIN tenants t ON t.id = d.tenant_id WHERE d.token_hash = $1 AND d.revoked_at IS NULL AND t.status = 'active'",
    [sha256(token)],
  );
  const d = r.rows[0];
  if (!d) return null;
  await db.query("UPDATE devices SET last_seen_at = now() WHERE id = $1", [d.id]);
  return { tenantId: d.tenant_id, deviceId: d.id, outletId: d.outlet_id, registerId: d.register_id, kind: d.kind };
}

export type ActivationResult = { ok: true; value: ActivateResponse } | { ok: false; reason: "invalid" | "expired" | "used" | "revoked" };

/** Tukar tautan aktivasi sekali pakai dengan token perangkat. Atomik: tautan yang sama tidak bisa dipakai dua kali. */
export async function activateDevice(db: SqlRunner, body: unknown): Promise<ActivationResult> {
  const parsed = activateRequestSchema.safeParse(body);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const hash = sha256(parsed.data.token);
  return db.transaction(async (tx) => {
    const claimed = await tx.query<{ device_id: string; expires_at: Date }>(
      "UPDATE device_activations SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL RETURNING device_id, expires_at",
      [hash],
    );
    const c = claimed.rows[0];
    if (!c) {
      const exists = await tx.query("SELECT 1 FROM device_activations WHERE token_hash = $1", [hash]);
      return { ok: false as const, reason: exists.rows.length ? ("used" as const) : ("invalid" as const) };
    }
    if (new Date(c.expires_at).getTime() < Date.now()) throw new ExpiredSignal();
    const dev = (await tx.query<{ id: string; kind: "register" | "owner"; name: string; revoked_at: Date | null }>("SELECT id, kind, name, revoked_at FROM devices WHERE id = $1", [c.device_id])).rows[0]!;
    if (dev.revoked_at) throw new RevokedSignal();
    const deviceToken = randomBytes(32).toString("base64url");
    await tx.query("UPDATE devices SET token_hash = $1, activated_at = now() WHERE id = $2", [sha256(deviceToken), dev.id]);
    return { ok: true as const, value: { deviceToken, device: { id: dev.id, kind: dev.kind, name: dev.name } } };
  }).catch(async (e) => {
    // Kedaluwarsa atau perangkat dicabut: transaksi di-rollback, jadi tautan tetap tidak terpakai; tolak.
    if (e instanceof ExpiredSignal) return { ok: false as const, reason: "expired" as const };
    if (e instanceof RevokedSignal) return { ok: false as const, reason: "revoked" as const };
    throw e;
  });
}

class ExpiredSignal extends Error {}
class RevokedSignal extends Error {}
