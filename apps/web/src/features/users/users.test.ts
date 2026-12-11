import { describe, expect, it } from "vitest";
import type { UserSnapshot } from "@laci/shared";
import { digits4, formFromUser, hhmm, NEW_USER, rowViews, toRequest, validateUserForm, type UserForm } from "./users";

const u = (o: Partial<UserSnapshot> & { id: string; name: string }): UserSnapshot => ({ role: "cashier", pinSalt: "", pinHash: "", active: true, pinUnlockedAt: null, schedule: { label: "Pagi 07:00–15:00", startMinute: 420, endMinute: 900 }, ...o });
const dimas = u({ id: "d", name: "Dimas Pratama" });
const hendra = u({ id: "h", name: "Hendra Wijaya", role: "owner", schedule: null });
const form = (o: Partial<UserForm> = {}): UserForm => ({ ...NEW_USER, name: "Sari Dewi", pin: "2468", pin2: "2468", ...o });

describe("pemformat input", () => {
  it("jam otomatis JJ:MM dan hanya angka", () => {
    expect(hhmm("0730")).toBe("07:30");
    expect(hhmm("07")).toBe("07");
    expect(hhmm("07:3x0999")).toBe("07:30");
    expect(digits4("12a345")).toBe("1234");
  });
});

describe("validasi formulir (urutan dan teks desain)", () => {
  const others = [dimas, hendra];
  it("formulir sah lolos", () => expect(validateUserForm(form(), others, false)).toBeNull());
  it("nama kosong, ganda tanpa membedakan huruf besar, boleh sama dengan miliknya sendiri", () => {
    expect(validateUserForm(form({ name: "  " }), others, false)).toBe("Isi nama pengguna.");
    expect(validateUserForm(form({ name: "dimas pratama" }), others, false)).toBe("Nama pengguna sudah dipakai.");
    expect(validateUserForm(form({ id: "d", name: "Dimas Pratama", resetPin: false }), others, false)).toBeNull();
  });
  it("jadwal khusus: format dan urutan jam", () => {
    expect(validateUserForm(form({ sched: "khusus", from: "7:00", to: "15:00" }), others, false)).toBe("Isi jam dengan format JJ:MM, misalnya 07:00.");
    expect(validateUserForm(form({ sched: "khusus", from: "15:00", to: "07:00" }), others, false)).toBe("Jam selesai harus setelah jam mulai.");
    expect(validateUserForm(form({ sched: "khusus", from: "08:00", to: "16:00" }), others, false)).toBeNull();
  });
  it("PIN: 4 digit, sama, tidak lemah", () => {
    expect(validateUserForm(form({ pin: "24", pin2: "24" }), others, false)).toBe("PIN harus 4 digit.");
    expect(validateUserForm(form({ pin2: "2469" }), others, false)).toBe("PIN dan pengulangannya tidak sama.");
    for (const p of ["1234", "4321", "5555"]) expect(validateUserForm(form({ pin: p, pin2: p }), others, false)).toBe("PIN terlalu mudah ditebak. Hindari 1234 atau empat angka yang sama.");
    expect(validateUserForm(form({ id: "d", name: "Dimas Pratama", resetPin: false, pin: "", pin2: "" }), others, false)).toBeNull(); // PIN lama dipertahankan
  });
  it("tidak boleh menonaktifkan saat shift berjalan; pemilik tidak diperiksa", () => {
    const f = formFromUser(dimas);
    expect(validateUserForm({ ...f, active: false }, others, true)).toBe("Tutup shift Dimas Pratama terlebih dahulu sebelum menonaktifkan.");
    expect(validateUserForm({ ...f, active: false }, others, false)).toBeNull();
    expect(validateUserForm({ ...f, active: true }, others, true)).toBeNull();
  });
});

describe("permintaan ke server", () => {
  it("pengguna baru mengirim jadwal dan PIN; ubah tanpa reset tidak mengirim PIN; pemilik tanpa jadwal dan status", () => {
    expect(toRequest(form({ sched: "khusus", from: "08:00", to: "16:00" }))).toEqual({ name: "Sari Dewi", schedule: { kind: "khusus", from: "08:00", to: "16:00" }, pin: "2468" });
    expect(toRequest(formFromUser(dimas))).toEqual({ name: "Dimas Pratama", schedule: { kind: "pagi" }, active: true });
    expect(toRequest({ ...formFromUser(hendra), resetPin: true, pin: "9753", pin2: "9753" })).toEqual({ name: "Hendra Wijaya", schedule: null, pin: "9753" });
  });
});

describe("baris daftar dan status", () => {
  const now = 1_000_000;
  const locked = { userId: "d", failed: 5, lockedUntil: now + 272_000, lockedAt: now - 28_000 };
  it("aktif, nonaktif, dan terkunci dengan hitung mundur MM:SS", () => {
    const v = rowViews([dimas, u({ id: "r", name: "Rina", active: false }), hendra], new Map([["d", locked]]), new Set(), now);
    expect(v.map((r) => r.status)).toEqual(["PIN terkunci · 04:32", "Nonaktif", "Aktif"]);
    expect(v.map((r) => r.locked)).toEqual([true, false, false]);
    expect(v[2]!.jadwal).toBe("Akses penuh");
  });
  it("kunci selesai setelah waktunya atau dibuka pemilik (pinUnlockedAt lebih baru)", () => {
    expect(rowViews([dimas], new Map([["d", locked]]), new Set(), now + 272_000)[0]!.status).toBe("Aktif");
    expect(rowViews([{ ...dimas, pinUnlockedAt: now }], new Map([["d", locked]]), new Set(), now)[0]!.locked).toBe(false);
  });
  it("keterangan 'Shift berjalan' hanya untuk kasir dengan shift terbuka", () => {
    const v = rowViews([dimas, hendra], new Map(), new Set(["d", "h"]), now);
    expect(v.map((r) => r.sub)).toEqual(["Kasir · Shift berjalan", "Pemilik"]);
  });
});
