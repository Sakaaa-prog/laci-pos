import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { UserSnapshot } from "@laci/shared";
import { LaciDB } from "../db/schema";
import { clearSession, restoreSession, saveSession } from "./sessionStore";

let db: LaciDB;
const user = (name: string, role: UserSnapshot["role"], active = true): UserSnapshot => ({ id: crypto.randomUUID(), name, role, pinSalt: "s", pinHash: "h", active, pinUnlockedAt: null, schedule: null });
const REG = "11111111-1111-4111-8111-111111111111";
const shift = (userId: string, over: Partial<{ closedAt: number | null; registerId: string }> = {}) => ({ id: crypto.randomUUID(), userId, userName: "x", label: "Pagi", registerId: REG, openedAt: 1, closedAt: null, openingCash: 0, ...over });

beforeEach(async () => {
  localStorage.clear();
  db = new LaciDB(`uji-${Math.random()}`);
  await db.meta.put({ key: "register", value: { id: REG, code: "L1" } });
});

describe("sesi kasir bertahan saat muat ulang (perubahan lebar layar, mode desktop/mobile)", () => {
  it("kasir dengan shift berjalan dipulihkan beserta layarnya", async () => {
    const dimas = user("Dimas", "cashier");
    await db.users.put(dimas);
    await db.shifts.put(shift(dimas.id));
    saveSession(dimas, "riwayat");
    expect(await restoreSession(db)).toEqual({ user: dimas, screen: "riwayat" });
  });

  it("tanpa shift berjalan, shift sudah ditutup, atau shift laci lain: tidak dipulihkan dan catatan dihapus", async () => {
    const dimas = user("Dimas", "cashier");
    await db.users.put(dimas);
    saveSession(dimas, "jual");
    expect(await restoreSession(db)).toBeNull();
    expect(localStorage.getItem("laci.session")).toBeNull();
    await db.shifts.put(shift(dimas.id, { closedAt: 5 }));
    saveSession(dimas, "jual");
    expect(await restoreSession(db)).toBeNull();
    await db.shifts.clear();
    await db.shifts.put(shift(dimas.id, { registerId: "22222222-2222-4222-8222-222222222222" }));
    saveSession(dimas, "jual");
    expect(await restoreSession(db)).toBeNull();
  });

  it("pemilik dan manajer tidak pernah disimpan (bukti PIN hanya di memori)", async () => {
    const owner = user("Hendra", "owner");
    await db.users.put(owner);
    await db.shifts.put(shift(owner.id));
    saveSession(owner, "ringkasan");
    expect(localStorage.getItem("laci.session")).toBeNull();
    expect(await restoreSession(db)).toBeNull();
  });

  it("pengguna dinonaktifkan atau tidak ada, dan keluar manual, tidak dipulihkan", async () => {
    const dimas = user("Dimas", "cashier");
    await db.users.put({ ...dimas, active: false });
    await db.shifts.put(shift(dimas.id));
    saveSession(dimas, "jual");
    expect(await restoreSession(db)).toBeNull();
    await db.users.put(dimas);
    saveSession(dimas, "jual");
    clearSession();
    expect(await restoreSession(db)).toBeNull();
  });

  it("layar yang tidak dikenal kembali ke jual; catatan rusak diabaikan", async () => {
    const dimas = user("Dimas", "cashier");
    await db.users.put(dimas);
    await db.shifts.put(shift(dimas.id));
    localStorage.setItem("laci.session", JSON.stringify({ userId: dimas.id, screen: "menu" }));
    expect(await restoreSession(db)).toEqual({ user: dimas, screen: "jual" });
    localStorage.setItem("laci.session", "{rusak");
    expect(await restoreSession(db)).toBeNull();
  });
});
