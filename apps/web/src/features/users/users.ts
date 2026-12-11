import { HHMM, isWeakPin, scheduleToInput, USER_TEXT, type ScheduleKind, type UserSaveRequest, type UserSnapshot } from "@laci/shared";
import type { PinState } from "../../db/schema";
import { countdown, isLocked } from "../login/auth";

/** Formulir pengguna (Main.dc.html, layar Kelola pengguna). */
export interface UserForm {
  id: string | null;
  name: string;
  role: UserSnapshot["role"];
  sched: ScheduleKind;
  from: string;
  to: string;
  pin: string;
  pin2: string;
  /** PIN baru diisi: selalu untuk pengguna baru, atas permintaan untuk pengguna lama. */
  resetPin: boolean;
  active: boolean;
}

export const ROLE_LABEL = { owner: "Pemilik", manager: "Manajer", cashier: "Kasir" } as const;
export const NEW_USER: UserForm = { id: null, name: "", role: "cashier", sched: "pagi", from: "", to: "", pin: "", pin2: "", resetPin: true, active: true };

export function formFromUser(u: UserSnapshot): UserForm {
  const s = scheduleToInput(u.schedule?.label);
  return { id: u.id, name: u.name, role: u.role, sched: s.kind, from: s.from ?? "", to: s.to ?? "", pin: "", pin2: "", resetPin: false, active: u.active };
}

/** Jam otomatis berformat JJ:MM dari angka yang diketik (desain: `hhmm`). */
export function hhmm(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
}
export const digits4 = (v: string) => v.replace(/\D/g, "").slice(0, 4);

const toMin = (v: string) => parseInt(v.slice(0, 2), 10) * 60 + parseInt(v.slice(3), 10);

/**
 * Teks galat formulir (urutan desain): nama, nama ganda, jam, PIN, shift berjalan. `others` = pengguna lain (termasuk nonaktif),
 * `hasOpenShift` = pengguna ini sedang punya shift berjalan. Null bila valid.
 */
export function validateUserForm(f: UserForm, others: Pick<UserSnapshot, "id" | "name">[], hasOpenShift: boolean): string | null {
  const name = f.name.trim();
  if (!name) return USER_TEXT.nameRequired;
  if (others.some((o) => o.id !== f.id && o.name.toLowerCase() === name.toLowerCase())) return USER_TEXT.nameTaken;
  if (f.role !== "owner" && f.sched === "khusus") {
    if (!HHMM.test(f.from) || !HHMM.test(f.to)) return USER_TEXT.timeFormat;
    if (toMin(f.to) <= toMin(f.from)) return USER_TEXT.timeOrder;
  }
  if (f.resetPin) {
    if (f.pin.length !== 4) return USER_TEXT.pinLength;
    if (f.pin !== f.pin2) return USER_TEXT.pinMismatch;
    if (isWeakPin(f.pin)) return USER_TEXT.pinWeak;
  }
  if (f.id && f.role !== "owner" && !f.active && hasOpenShift) return USER_TEXT.shiftOpen(name);
  return null;
}

/** Isi permintaan ke server: PIN hanya dikirim bila diatur (baru atau reset). */
export function toRequest(f: UserForm): UserSaveRequest {
  return {
    name: f.name.trim(),
    schedule: f.role === "owner" ? null : { kind: f.sched, ...(f.sched === "khusus" ? { from: f.from, to: f.to } : {}) },
    ...(f.resetPin ? { pin: f.pin } : {}),
    ...(f.id && f.role !== "owner" ? { active: f.active } : {}),
  };
}

export interface UserRowView {
  user: UserSnapshot;
  sub: string;
  jadwal: string;
  status: string;
  sbg: string;
  sfg: string;
  locked: boolean;
}

/**
 * Baris daftar. Kunci PIN kasir bersifat lokal per perangkat (`pinState`): status "PIN terkunci" menunjukkan kunci di
 * perangkat yang sedang dipakai pemilik.
 */
export function rowViews(users: UserSnapshot[], pin: Map<string, PinState>, openShiftUserIds: Set<string>, now: number): UserRowView[] {
  return users.map((u) => {
    const st = pin.get(u.id);
    const locked = u.role === "cashier" && isLocked(st, u, now);
    const [status, sbg, sfg] = locked ? [`PIN terkunci · ${countdown((st?.lockedUntil ?? now) - now)}`, "#FBEBD0", "#7A4300"] : u.active ? ["Aktif", "#DCEFE8", "#0B5B42"] : ["Nonaktif", "#E3E8E5", "#1B2421"];
    const running = u.role === "cashier" && openShiftUserIds.has(u.id);
    return { user: u, sub: running ? `${ROLE_LABEL[u.role]} · Shift berjalan` : ROLE_LABEL[u.role], jadwal: u.schedule?.label ?? (u.role === "owner" ? "Akses penuh" : "-"), status: status!, sbg: sbg!, sfg: sfg!, locked };
  });
}
