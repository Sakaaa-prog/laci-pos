import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { hashPin, randomSalt, type UserSnapshot } from "@laci/shared";
import { LaciDB } from "../../db/schema";
import { ApiError, type Api } from "../../sync/api";
import { clearOwnerAuth, getOwnerAuth } from "../../sync/ownerSession";
import { setClockOffset } from "./clock";
import { attemptLogin, countdown, attemptOwnerLogin, isLocked, LOCK_MS, logout, needsServerPin, TEXT, userChip } from "./auth";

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

const fakeApi = (pinLogin: Api["pinLogin"]) => ({ pinLogin }) as unknown as Api;

describe("login pemilik/manajer (verifikasi server, hanya online)", () => {
  beforeEach(() => clearOwnerAuth());

  it("hanya selain kasir yang membuktikan PIN ke server; perangkat tidak memegang hash mereka", () => {
    expect(needsServerPin(owner)).toBe(true);
    expect(needsServerPin({ role: "manager" })).toBe(true);
    expect(needsServerPin(dimas)).toBe(false);
  });

  it("PIN benar: token disimpan di memori saja, login tercatat di audit", async () => {
    const r = await attemptOwnerLogin(db, fakeApi(async () => ({ token: "t-abc", expiresAt: 1, user: { id: owner.id, name: owner.name, role: "owner" } })), owner, "9999", at(10), TZ);
    expect(r.kind).toBe("ok");
    expect(getOwnerAuth()).toBe("t-abc");
    expect(JSON.stringify(await db.meta.toArray())).not.toContain("t-abc");
    expect((await db.audit.toArray()).map((a) => a.action)).toEqual(["login"]);
  });

  it("tanpa koneksi (galat jaringan) tidak bisa masuk dan tanpa token; 401 PIN salah; 423 terkunci (hitungan di server)", async () => {
    const fail = (e: unknown) => fakeApi(async () => Promise.reject(e));
    expect(await attemptOwnerLogin(db, fail(new TypeError("Failed to fetch")), owner, "9999", at(10), TZ)).toEqual({ kind: "offline" });
    expect(await attemptOwnerLogin(db, fail(new ApiError(401, "bad_pin")), owner, "0000", at(10), TZ)).toEqual({ kind: "bad" });
    expect(await attemptOwnerLogin(db, fail(new ApiError(423, "locked")), owner, "9999", at(10), TZ)).toMatchObject({ kind: "locked" });
    expect(getOwnerAuth()).toBeUndefined();
    expect(await db.audit.count()).toBe(0);
    expect(await db.pinState.count()).toBe(0);
  });
});

describe("countdown kunci PIN", () => {
  it("mm:ss, dibulatkan ke atas, tidak negatif", () => {
    expect(countdown(300_000)).toBe("05:00");
    expect(countdown(272_100)).toBe("04:33");
    expect(countdown(59_001)).toBe("01:00");
    expect(countdown(9_000)).toBe("00:09");
    expect(countdown(-5)).toBe("00:00");
    expect(TEXT.lockedIn(272_000)).toBe("Terlalu banyak percobaan. Coba lagi dalam 04:32.");
  });

  it("hasil locked membawa waktu berakhirnya kunci (lokal dan dari server)", async () => {
    for (let i = 0; i < 4; i++) await attemptLogin(db, dimas, "0000", at(10), TZ);
    expect(await attemptLogin(db, dimas, "0000", at(10), TZ)).toEqual({ kind: "locked", until: at(10).getTime() + LOCK_MS });
    expect(await attemptLogin(db, dimas, "1111", at(10, 2), TZ)).toEqual({ kind: "locked", until: at(10).getTime() + LOCK_MS });
    const api = { pinLogin: async () => Promise.reject(new ApiError(423, "locked", undefined, 120)) } as unknown as Api;
    const r = await attemptOwnerLogin(db, api, owner, "9999", at(10), TZ);
    expect(r.kind).toBe("locked");
    expect((r as { until: number }).until - Date.now()).toBeGreaterThan(119_000);
  });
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
    expect(await attemptOwnerLogin(db, fakeApi(async () => ({ token: "t-1", expiresAt: 1, user: { id: owner.id, name: owner.name, role: "owner" } })), owner, "9999", at(3, 0), TZ)).toEqual({ kind: "ok", outsideSchedule: false });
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
  it("buka kunci dari jam server dibandingkan setelah digeser selisih jam", () => {
    const st = { userId: "x", failed: 5, lockedUntil: 10_000, lockedAt: 5_000 };
    try {
      // Jam perangkat tertinggal 3 dtk dari server: buka kunci server di 7.000 sebenarnya sebelum kunci (5.000 + 3.000 = 8.000 jam server).
      setClockOffset(3_000);
      expect(isLocked(st, { pinUnlockedAt: 7_000 }, 6_000)).toBe(true);
      expect(isLocked(st, { pinUnlockedAt: 9_000 }, 6_000)).toBe(false);
      setClockOffset(0);
      expect(isLocked(st, { pinUnlockedAt: 7_000 }, 6_000)).toBe(false);
    } finally {
      setClockOffset(0);
    }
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
