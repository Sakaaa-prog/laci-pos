import type { UserSnapshot } from "@laci/shared";
import type { LaciDB } from "../db/schema";
import type { Screen } from "./session";

const KEY = "laci.session";
const CASHIER_SCREENS: Screen[] = ["jual", "riwayat", "shift"];

/**
 * Sesi kasir disimpan di perangkat (hanya ID pengguna dan layar) agar tidak hilang saat halaman dimuat ulang: ganti mode
 * desktop/mobile di peramban, pembaruan PWA otomatis, atau tab dipulihkan. Pemilik dan manajer tidak pernah disimpan:
 * bukti PIN mereka hanya di memori (disengaja), jadi setelah muat ulang mereka masuk lagi dengan PIN.
 */
export function saveSession(user: UserSnapshot, screen: Screen): void {
  if (user.role !== "cashier") return clearSession();
  try {
    localStorage.setItem(KEY, JSON.stringify({ userId: user.id, screen }));
  } catch {
    /* penyimpanan penuh atau diblokir: sesi tetap berjalan di memori */
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* diabaikan */
  }
}

/** Pulihkan kasir yang shiftnya masih berjalan di laci ini; selain itu hapus catatan dan kembali ke layar masuk. */
export async function restoreSession(db: LaciDB): Promise<{ user: UserSnapshot; screen: Screen } | null> {
  let saved: { userId?: unknown; screen?: unknown } | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    saved = null;
  }
  if (!saved || typeof saved.userId !== "string") {
    clearSession();
    return null;
  }
  const user = await db.users.get(saved.userId);
  const registerId = ((await db.meta.get("register"))?.value as { id?: string } | null | undefined)?.id;
  const hasShift = user ? (await db.shifts.filter((s) => s.closedAt == null && s.userId === user.id && (!registerId || s.registerId === registerId)).count()) > 0 : false;
  if (!user || !user.active || user.role !== "cashier" || !hasShift) {
    clearSession();
    return null;
  }
  const screen = CASHIER_SCREENS.find((s) => s === saved!.screen) ?? "jual";
  return { user, screen };
}
