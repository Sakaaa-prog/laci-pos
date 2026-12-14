import { randomInt, randomUUID } from "node:crypto";
import { hashPin, isWeakPin, randomSalt } from "@laci/shared";
import type { SqlRunner } from "../db/sql";
import { hashPinSecret } from "../lib/pinSecret";
import { issueRecoveryCode } from "../modules/recovery";
import { createOutlet, createRegister, createTenant, createUser, linkDevice } from "./index";

/**
 * Alat penyedia (penjual): menyiapkan pelanggan baru dan menangani PIN pemilik yang hilang. Hanya dijalankan lokal oleh penjual dengan
 * akses basis data (pnpm admin); tidak ada pendaftaran mandiri, paket, kuota, atau tagihan. Rahasia (PIN awal, kode pemulihan) hanya
 * dikembalikan sekali kepada pemanggil dan tidak pernah masuk audit atau log.
 */

/** PIN acak 4 digit yang bukan PIN lemah. */
export function randomPin(): string {
  for (;;) {
    const p = String(randomInt(0, 10000)).padStart(4, "0");
    if (!isWeakPin(p)) return p;
  }
}

const codeFromName = (name: string) => name.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase().padEnd(3, "X");

export interface NewCustomer {
  name: string;
  ownerName: string;
  /** PIN awal pemilik; bila kosong dibuat acak dan dikembalikan sekali. */
  ownerPin?: string;
  outletName?: string;
  timezone?: string;
  /** Masa berlaku tautan aktivasi pemilik (menit); bawaan 24 jam. */
  ttlMinutes?: number;
}
export interface CreatedCustomer {
  tenantId: string;
  outletId: string;
  registerId: string;
  ownerId: string;
  ownerPin: string;
  recoveryCode: string;
  activation: { deviceId: string; token: string; expiresAt: Date };
}

/** Buat pelanggan baru: tenant, gerai, satu laci, pemilik dengan PIN awal, kode pemulihan pertama, dan tautan aktivasi HP pemilik (sekali pakai). */
export async function createCustomer(db: SqlRunner, a: NewCustomer): Promise<CreatedCustomer> {
  const name = a.name.trim();
  const ownerName = a.ownerName.trim();
  if (!name) throw new Error("Nama pelanggan wajib diisi.");
  if (!ownerName) throw new Error("Nama pemilik wajib diisi.");
  const pin = a.ownerPin ?? randomPin();
  if (!/^\d{4}$/.test(pin)) throw new Error("PIN harus 4 digit angka.");
  if (isWeakPin(pin)) throw new Error("PIN terlalu mudah ditebak. Hindari 1234, 4321, atau empat angka yang sama.");
  const tenantId = await createTenant(db, { name });
  const outletName = a.outletName?.trim() || name;
  const outletId = await createOutlet(db, { tenantId, name: outletName, code: codeFromName(outletName), timezone: a.timezone ?? "Asia/Makassar" });
  const registerId = await createRegister(db, { tenantId, outletId, name: "Laci 1", code: "L1" });
  const ownerId = await createUser(db, { tenantId, name: ownerName, role: "owner", pin, outletIds: [outletId] });
  const issued = await issueRecoveryCode(db, tenantId, { id: ownerId, name: ownerName }, { actorId: null, actorName: "Penyedia", deviceId: null });
  const activation = await linkDevice(db, { tenantId, outletId, kind: "owner", name: "HP pemilik", ttlMinutes: a.ttlMinutes ?? 24 * 60 });
  return { tenantId, outletId, registerId, ownerId, ownerPin: pin, recoveryCode: issued.code, activation };
}

export interface TenantRow {
  id: string;
  name: string;
  status: "active" | "suspended";
  createdAt: string;
  activeDevices: number;
  users: number;
}
export async function listTenants(db: SqlRunner): Promise<TenantRow[]> {
  const r = await db.query<{ id: string; name: string; status: "active" | "suspended"; created_at: Date; devices: number; users: number }>(
    `SELECT t.id, t.name, t.status, t.created_at,
            (SELECT count(*)::int FROM devices d WHERE d.tenant_id = t.id AND d.revoked_at IS NULL AND d.activated_at IS NOT NULL) AS devices,
            (SELECT count(*)::int FROM users u WHERE u.tenant_id = t.id AND u.active) AS users
       FROM tenants t ORDER BY t.created_at, t.name`,
  );
  return r.rows.map((x) => ({ id: x.id, name: x.name, status: x.status, createdAt: new Date(x.created_at).toISOString(), activeDevices: Number(x.devices), users: Number(x.users) }));
}

/** Nonaktifkan atau aktifkan pelanggan. Perangkat pelanggan nonaktif langsung ditolak server (401); data tetap utuh. */
export async function setTenantStatus(db: SqlRunner, tenantId: string, status: "active" | "suspended"): Promise<void> {
  const r = await db.query("UPDATE tenants SET status = $2 WHERE id = $1 RETURNING id", [tenantId, status]);
  if (!r.rows.length) throw new Error("Pelanggan tidak ditemukan.");
}

/**
 * Atur ulang PIN pemilik (kode pemulihan hilang). Wajib `confirmedIdentity`: penjual harus memverifikasi identitas pemilik lebih dulu.
 * Efek: PIN baru (acak bila tidak diberikan), kode pemulihan dan hitungan percobaan dihapus, kunci PIN direset, semua token pemilik dicabut,
 * dan satu baris audit "PIN pemilik diatur ulang oleh penyedia" (tanpa PIN).
 */
export async function resetOwnerPin(db: SqlRunner, a: { tenantId: string; userId?: string; pin?: string; confirmedIdentity: boolean }): Promise<{ ownerId: string; ownerName: string; pin: string }> {
  if (!a.confirmedIdentity) throw new Error("Verifikasi identitas pemilik dulu (nama usaha, nomor telepon terdaftar, dan bukti pembelian), lalu jalankan ulang dengan --konfirmasi-verifikasi.");
  const pin = a.pin ?? randomPin();
  if (!/^\d{4}$/.test(pin)) throw new Error("PIN harus 4 digit angka.");
  if (isWeakPin(pin)) throw new Error("PIN terlalu mudah ditebak. Hindari 1234, 4321, atau empat angka yang sama.");
  const salt = randomSalt();
  const cols = [salt, await hashPin(pin, salt), await hashPinSecret(pin)];
  return db.transaction(async (tx) => {
    const owners = (await tx.query<{ id: string; name: string }>("SELECT id, name FROM users WHERE tenant_id = $1 AND role = 'owner' AND active ORDER BY name", [a.tenantId])).rows;
    const owner = a.userId ? owners.find((o) => o.id === a.userId) : owners.length === 1 ? owners[0] : undefined;
    if (!owner) throw new Error(owners.length > 1 && !a.userId ? "Ada lebih dari satu pemilik; berikan --user." : "Pemilik tidak ditemukan di pelanggan ini.");
    await tx.query("UPDATE users SET pin_salt = $2, pin_hash = $3, pin_secret = $4, pin_failed_count = 0, locked_until = NULL, pin_unlocked_at = now() WHERE id = $1", [owner.id, ...cols]);
    await tx.query("DELETE FROM owner_recovery_codes WHERE user_id = $1", [owner.id]);
    await tx.query("DELETE FROM recovery_lockouts WHERE tenant_id = $1", [a.tenantId]);
    await tx.query("DELETE FROM auth_tokens WHERE user_id = $1", [owner.id]);
    // Hanya peristiwa; PIN tidak pernah dicatat.
    await tx.query("INSERT INTO audit_log (id, tenant_id, actor_id, actor_name, action, meta, at, device_id) VALUES ($1,$2,NULL,'Penyedia','owner_pin_reset_provider','{}', now(), NULL)", [randomUUID(), a.tenantId]);
    return { ownerId: owner.id, ownerName: owner.name, pin };
  });
}
