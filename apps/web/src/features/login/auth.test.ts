import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { hashPin, randomSalt, type UserSnapshot } from "@laci/shared";
import { LaciDB } from "../../db/schema";
import { attemptLogin, isLocked, LOCK_MS, logout, userChip } from "./auth";

const TZ = "Asia/Makassar";
let db: LaciDB;
let dimas: UserSnapshot;
let owner: UserSnapshot;

async function mk(name: string, role: UserSnapshot["role"], pin: string, schedule: UserSnapshot["schedule"]): Promise<UserSnapshot> {
  const salt = randomSalt();
  return { id: crypto.randomUUID(), name, role, pinSalt: salt, pinHash: await hashPin(pin, salt), active: true, pinUnlockedAt: null, schedule };
}
// 11 Des 2026 14:52 WITA
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 11, h - 8, m));

beforeEach(async () => {
  db = new LaciDB(`uji-${Math.random()}`);
  dimas = await mk("Dimas Pratama", "cashier", "1111", { label: "Pagi 07:00–15:00", startMinute: 420, endMinute: 900 });
  owner = await mk("Hendra Wijaya", "owner", "9999", null);
});

describe("attemptLogin", () => {
  it("PIN benar: berhasil dan mencatat Login berhasil", async () => {
    expect(await attemptLogin(db, dimas, "1111", at(14, 52), TZ)).toEqual({ kind: "ok", outsideSchedule: false });
    const rows = await db.audit.toArray();
    expect(rows.map((r) => r.action)).toEqual(["login"]);
    expect(rows[0]?.actorName).toBe("Dimas Pratama");
  });

  it("di luar jadwal tetap berhasil dan mencatat satu baris tambahan", async () => {
    const r = await attemptLogin(db, dimas, "1111", at(20, 0), TZ);
    expect(r).toEqual({ kind: "ok", outsideSchedule: true });
    expect((await db.audit.toArray()).map((a) => a.action).sort()).toEqual(["login", "login_outside_schedule"]);
  });

  it("pemilik tidak pernah di luar jadwal", async () => {
    expect(await attemptLogin(db, owner, "9999", at(3, 0), TZ)).toEqual({ kind: "ok", outsideSchedule: false });
  });

  it("PIN salah: ditolak tanpa audit", async () => {
    expect(await attemptLogin(db, dimas, "0000", at(10), TZ)).toEqual({ kind: "bad" });
    expect(await db.audit.count()).toBe(0);
  });

  it("5 kali salah berturut-turut mengunci 5 menit, PIN benar pun ditolak", async () => {
    for (let i = 0; i < 4; i++) expect((await attemptLogin(db, dimas, "0000", at(10), TZ)).kind).toBe("bad");
    expect((await attemptLogin(db, dimas, "0000", at(10), TZ)).kind).toBe("locked");
    expect((await attemptLogin(db, dimas, "1111", at(10, 4), TZ)).kind).toBe("locked");
    expect((await attemptLogin(db, dimas, "1111", new Date(at(10).getTime() + LOCK_MS + 1000), TZ)).kind).toBe("ok");
  });

  it("login berhasil mengatur ulang hitungan salah", async () => {
    for (let i = 0; i < 4; i++) await attemptLogin(db, dimas, "0000", at(10), TZ);
    await attemptLogin(db, dimas, "1111", at(10), TZ);
    for (let i = 0; i < 4; i++) expect((await attemptLogin(db, dimas, "0000", at(10), TZ)).kind).toBe("bad");
  });

  it("pemilik membuka kunci lewat snapshot (pinUnlockedAt lebih baru dari kunci)", async () => {
    for (let i = 0; i < 5; i++) await attemptLogin(db, dimas, "0000", at(10), TZ);
    expect((await attemptLogin(db, dimas, "1111", at(10, 1), TZ)).kind).toBe("locked");
    const unlocked = { ...dimas, pinUnlockedAt: at(10, 2).getTime() };
    expect((await attemptLogin(db, unlocked, "1111", at(10, 3), TZ)).kind).toBe("ok");
  });

  it("pengguna nonaktif tidak bisa masuk", async () => {
    expect((await attemptLogin(db, { ...dimas, active: false }, "1111", at(10), TZ)).kind).toBe("bad");
  });
});

describe("isLocked", () => {
  it("kunci yang sudah lewat tidak berlaku", () => {
    expect(isLocked({ userId: "x", failed: 0, lockedUntil: 100, lockedAt: 0 }, { pinUnlockedAt: null }, 200)).toBe(false);
  });
});

describe("logout", () => {
  it("mencatat Logout", async () => {
    await logout(db, dimas);
    expect((await db.audit.toArray())[0]?.action).toBe("logout");
  });
});

describe("chip status kartu pengguna", () => {
  it("urutan: shift berjalan, pemilik, jadwal sekarang, di luar jadwal", () => {
    expect(userChip(dimas, true, 600).label).toBe("Shift berjalan");
    expect(userChip(owner, false, 600).label).toBe("Pemilik");
    expect(userChip(dimas, false, 600).label).toBe("Jadwal sekarang");
    expect(userChip(dimas, false, 1200).label).toBe("Di luar jadwal");
  });
});
