import { auditText, inLoginWindow, minuteOfDay, verifyPin, type AuditAction, type AuditMeta, type UserSnapshot } from "@laci/shared";
import type { LaciDB, PinState } from "../../db/schema";
import { ApiError, type Api } from "../../sync/api";
import { enqueue } from "../../sync/outbox";
import { getClockOffset } from "./clock";
import { setOwnerAuth } from "../../sync/ownerSession";

export const MAX_FAILED_PINS = 5;
export const LOCK_MS = 5 * 60_000;

export const TEXT = {
  badPin: "PIN tidak sesuai. Silakan coba kembali.",
  locked: "Terlalu banyak percobaan. Coba lagi dalam 5 menit.", // tambahan di luar desain (disetujui)
  /** Hitung mundur (disetujui pemilik produk): sisa kunci dalam MM:SS, mis. "Coba lagi dalam 04:32." */
  lockedIn: (ms: number) => `Terlalu banyak percobaan. Coba lagi dalam ${countdown(ms)}.`,
  ownerOffline: "Masuk sebagai pemilik memerlukan koneksi internet.", // tambahan di luar desain (disetujui)
} as const;

/** mm:dd dari milidetik, dibulatkan ke atas ke detik. */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export type LoginResult = { kind: "ok"; outsideSchedule: boolean } | { kind: "bad" } | { kind: "locked"; until: number };
export type OwnerLoginResult = LoginResult | { kind: "offline" };

/** Peran selain kasir membuktikan PIN ke server; kasir memakai verifikasi lokal (bisa offline). */
export const needsServerPin = (u: Pick<UserSnapshot, "role">) => u.role !== "cashier";

/** Kunci berlaku bila belum lewat dan pemilik belum membukanya setelah kunci dipasang. */
export function isLocked(state: PinState | undefined, user: Pick<UserSnapshot, "pinUnlockedAt">, now: number): boolean {
  if (!state?.lockedUntil || state.lockedUntil <= now) return false;
  // pinUnlockedAt memakai jam server; lockedAt jam perangkat, jadi digeser dengan selisih jam dari snapshot.
  if (user.pinUnlockedAt != null && state.lockedAt != null && user.pinUnlockedAt > state.lockedAt + getClockOffset()) return false;
  return true;
}

/** Catat peristiwa audit lokal dan antrekan ke server (satu transaksi). */
export async function writeAudit(db: LaciDB, actor: Pick<UserSnapshot, "id" | "name">, action: AuditAction, meta: AuditMeta = {}, at = Date.now()) {
  const id = crypto.randomUUID();
  await db.transaction("rw", [db.audit, db.outbox], async () => {
    await db.audit.add({ id, at, actorId: actor.id, actorName: actor.name, action, meta });
    await enqueue(db, "audit.log", { id, actorId: actor.id, actorName: actor.name, action, meta: Object.fromEntries(Object.entries(meta).filter(([, v]) => v !== undefined)), at });
  });
}
export { auditText };

/**
 * Coba masuk dengan PIN. Bekerja offline (hash PIN ada di perangkat). Lima kali salah berturut-turut mengunci
 * akun 5 menit. Login yang berhasil dicatat; di luar jendela jadwal dicatat satu baris tambahan.
 */
export async function attemptLogin(db: LaciDB, user: UserSnapshot, pin: string, now: Date, timeZone: string): Promise<LoginResult> {
  const t = now.getTime();
  const state = await db.pinState.get(user.id);
  if (isLocked(state, user, t)) return { kind: "locked", until: state!.lockedUntil! };

  const ok = user.active && (await verifyPin(pin, user.pinSalt, user.pinHash));
  if (!ok) {
    const failed = (state && (!state.lockedUntil || state.lockedUntil > t || user.pinUnlockedAt != null) ? state.failed : 0) + 1;
    if (failed >= MAX_FAILED_PINS) {
      await db.pinState.put({ userId: user.id, failed: 0, lockedUntil: t + LOCK_MS, lockedAt: t });
      return { kind: "locked", until: t + LOCK_MS };
    }
    await db.pinState.put({ userId: user.id, failed, lockedUntil: state?.lockedUntil ?? null, lockedAt: state?.lockedAt ?? null });
    return { kind: "bad" };
  }

  await db.pinState.delete(user.id);
  await writeAudit(db, user, "login", {}, t);
  const outside = !inLoginWindow(minuteOfDay(now, timeZone), user.schedule);
  if (outside) await writeAudit(db, user, "login_outside_schedule", { schedule: user.schedule?.label }, t);
  return { kind: "ok", outsideSchedule: outside };
}

/**
 * Masuk pemilik/manajer: PIN diverifikasi server (argon2id, kunci 5 kali salah → 5 menit di server). Hash PIN mereka tidak
 * ada di perangkat, jadi tanpa koneksi tidak bisa masuk. Token bukti disimpan hanya di memori.
 */
export async function attemptOwnerLogin(db: LaciDB, api: Api, user: UserSnapshot, pin: string, now: Date, timeZone: string): Promise<OwnerLoginResult> {
  if (!user.active) return { kind: "bad" };
  try {
    const r = await api.pinLogin(user.id, pin);
    setOwnerAuth(r.token);
  } catch (e) {
    if (e instanceof ApiError) return e.status === 423 ? { kind: "locked", until: Date.now() + (e.retryAfterSec ?? LOCK_MS / 1000) * 1000 } : e.status === 401 ? { kind: "bad" } : { kind: "offline" };
    return { kind: "offline" };
  }
  const t = now.getTime();
  await writeAudit(db, user, "login", {}, t);
  const outside = !inLoginWindow(minuteOfDay(now, timeZone), user.schedule);
  if (outside) await writeAudit(db, user, "login_outside_schedule", { schedule: user.schedule?.label }, t);
  return { kind: "ok", outsideSchedule: outside };
}

export async function logout(db: LaciDB, user: UserSnapshot, now = Date.now()) {
  await writeAudit(db, user, "logout", {}, now);
}

export type ChipKind = "shift" | "owner" | "now" | "outside";

/** Chip status di kartu pengguna (urutan dan teks dari desain). */
export function userChip(user: UserSnapshot, hasOpenShift: boolean, minute: number): { kind: ChipKind; label: string } {
  if (hasOpenShift) return { kind: "shift", label: "Shift berjalan" };
  if (user.role === "owner") return { kind: "owner", label: "Pemilik" };
  return inLoginWindow(minute, user.schedule) ? { kind: "now", label: "Jadwal sekarang" } : { kind: "outside", label: "Di luar jadwal" };
}

export const roleLabel = (r: UserSnapshot["role"]) => (r === "owner" ? "Pemilik" : r === "manager" ? "Manajer" : "Kasir");
export const scheduleLabel = (u: UserSnapshot) => (u.role === "owner" ? "Akses penuh" : (u.schedule?.label ?? "Tanpa jadwal"));
