import { describe, expect, it } from "vitest";
import { auditText } from "./audit";
import { isWeakPin, scheduleFromInput, scheduleToInput, userChanges, userErrorText, USER_TEXT } from "./users";

describe("jadwal", () => {
  it("Pagi, Siang, dan Khusus memakai label desain", () => {
    expect(scheduleFromInput({ kind: "pagi" })).toEqual({ label: "Pagi 07:00–15:00", startMinute: 420, endMinute: 900 });
    expect(scheduleFromInput({ kind: "siang" })).toEqual({ label: "Siang 15:00–23:00", startMinute: 900, endMinute: 1380 });
    expect(scheduleFromInput({ kind: "khusus", from: "08:30", to: "16:00" })).toEqual({ label: "Khusus 08:30–16:00", startMinute: 510, endMinute: 960 });
  });
  it("jam salah format atau terbalik ditolak", () => {
    for (const [from, to] of [["7:00", "15:00"], ["24:00", "25:00"], ["07:60", "15:00"], ["", ""]]) expect(scheduleFromInput({ kind: "khusus", from, to })).toBe("time_format");
    expect(scheduleFromInput({ kind: "khusus", from: "15:00", to: "15:00" })).toBe("time_order");
    expect(scheduleFromInput({ kind: "khusus", from: "15:00", to: "07:00" })).toBe("time_order");
  });
  it("label tersimpan dikenali kembali", () => {
    expect(scheduleToInput("Pagi 07:00–15:00")).toEqual({ kind: "pagi" });
    expect(scheduleToInput("Siang 15:00–23:00")).toEqual({ kind: "siang" });
    expect(scheduleToInput("Khusus 08:30–16:00")).toEqual({ kind: "khusus", from: "08:30", to: "16:00" });
    expect(scheduleToInput(null)).toEqual({ kind: "pagi" });
  });
});

describe("PIN lemah", () => {
  it("menolak 1234, 4321, dan empat angka sama; menerima yang lain", () => {
    for (const p of ["1234", "4321", "0000", "1111", "9999"]) expect(isWeakPin(p), p).toBe(true);
    for (const p of ["2468", "1357", "1233", "0123"]) expect(isWeakPin(p), p).toBe(false);
  });
});

describe("teks audit dan galat", () => {
  it("perubahan berurutan persis desain", () => {
    expect(userChanges({ name: "A", schedule: "Pagi 07:00–15:00", active: true }, { name: "B", schedule: "Siang 15:00–23:00", active: false }, true)).toEqual(["nama A menjadi B", "jadwal Pagi 07:00–15:00 menjadi Siang 15:00–23:00", "PIN diatur ulang", "dinonaktifkan"]);
    expect(userChanges({ name: "A", schedule: null, active: false }, { name: "A", schedule: null, active: true }, false)).toEqual(["diaktifkan kembali"]);
    expect(userChanges({ name: "A", schedule: "x", active: true }, { name: "A", schedule: "x", active: true }, false)).toEqual([]);
  });
  it("teks audit pengguna", () => {
    expect(auditText("user_create", { name: "Sari", role: "Kasir", schedule: "Pagi 07:00–15:00" })).toBe("Pengguna ditambah: Sari (Kasir, Pagi 07:00–15:00)");
    expect(auditText("user_update", { name: "Sari", changes: "" })).toBe("Pengguna Sari diubah: tanpa perubahan");
    expect(auditText("pin_unlock", { name: "Sari" })).toBe("PIN Sari dibuka kuncinya");
  });
  it("kode galat server dipetakan ke teks desain", () => {
    expect(userErrorText("shift_open", "Dimas")).toBe("Tutup shift Dimas terlebih dahulu sebelum menonaktifkan.");
    expect(userErrorText("pin_weak", "")).toBe(USER_TEXT.pinWeak);
    expect(userErrorText("name_taken", "")).toBe("Nama pengguna sudah dipakai.");
    expect(userErrorText("apa-saja", "")).toBe("Pengguna belum tersimpan. Pastikan perangkat online, lalu coba lagi.");
  });
});
