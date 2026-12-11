import { describe, expect, it } from "vitest";
import { auditText } from "./audit";
import { inLoginWindow } from "./schedule";
import { businessDate, formatDateTimeLabel, minuteOfDay } from "./time";

const pagi = { label: "Pagi 07:00–15:00", startMinute: 420, endMinute: 900 };

describe("jendela masuk", () => {
  it("dimulai 30 menit sebelum jam mulai dan berakhir tepat di jam selesai", () => {
    expect(inLoginWindow(389, pagi)).toBe(false);
    expect(inLoginWindow(390, pagi)).toBe(true);
    expect(inLoginWindow(900, pagi)).toBe(true);
    expect(inLoginWindow(901, pagi)).toBe(false);
  });
  it("pemilik tanpa jadwal selalu di dalam jendela", () => {
    expect(inLoginWindow(0, null)).toBe(true);
  });
});

describe("waktu di zona outlet", () => {
  // 11 Des 2026 06:52 UTC = 14:52 WITA = 13:52 WIB
  const d = new Date("2026-12-11T06:52:00Z");
  it("memakai zona waktu outlet", () => {
    expect(minuteOfDay(d, "Asia/Makassar")).toBe(14 * 60 + 52);
    expect(minuteOfDay(d, "Asia/Jakarta")).toBe(13 * 60 + 52);
  });
  it("format bilah atas sama dengan desain", () => {
    expect(formatDateTimeLabel(d, "Asia/Makassar")).toBe("Jum 11 Des 2026 · 14:52");
  });
  it("tanggal bisnis mengikuti zona outlet, bukan UTC", () => {
    const late = new Date("2026-12-11T17:30:00Z"); // 01:30 WITA hari berikutnya
    expect(businessDate(late, "Asia/Makassar")).toBe("2026-12-12");
    expect(businessDate(late, "UTC")).toBe("2026-12-11");
  });
});

describe("teks audit (contoh di desain)", () => {
  it("merender teks yang sama dengan prototipe", () => {
    expect(auditText("login")).toBe("Login berhasil");
    expect(auditText("login_outside_schedule", { schedule: "Pagi 07:00–15:00" })).toBe("Login di luar jadwal (Pagi 07:00–15:00)");
    expect(auditText("shift_open", { modal: 200000 })).toBe("Shift dibuka dengan modal awal Rp200.000");
    expect(auditText("cash_out", { amount: 15000, note: "Pembelian es batu" })).toBe("Kas keluar Rp15.000: Pembelian es batu");
  });
});
