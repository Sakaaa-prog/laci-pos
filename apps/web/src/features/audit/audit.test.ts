import { describe, expect, it } from "vitest";
import type { AuditRow } from "../../db/schema";
import { auditLines } from "./audit";

const TZ = "Asia/Makassar";
const NOW = new Date("2026-12-11T06:30:00Z"); // 14:30 WITA
const row = (n: number, action: AuditRow["action"], meta: AuditRow["meta"] = {}, at = NOW.getTime() - n * 60_000): AuditRow => ({ id: `a${n}`, at, actorId: "u", actorName: "Dimas Pratama", action, meta });

describe("log audit", () => {
  it("teks baris sama dengan contoh desain untuk semua jenis peristiwa", () => {
    const rows: AuditRow[] = [
      row(10, "login"),
      row(9, "login_outside_schedule", { schedule: "Pagi 07:00-15:00" }),
      row(8, "shift_open", { modal: 200000 }),
      row(7, "cash_out", { amount: 15000, note: "Pembelian es batu" }),
      row(6, "cash_in", { amount: 50000, note: "Tambah kembalian" }),
      row(5, "void_request", { receipt: "#1031", reason: "Salah input" }),
      row(4, "void_approve", { receipt: "#1031", total: 8000, reason: "Salah input" }),
      row(3, "void_reject", { receipt: "#1032" }),
      row(2, "shift_close", { counted: 235000, expected: 235000, diffText: "Sesuai." }),
      row(1, "logout"),
    ];
    expect(auditLines(rows, TZ, NOW).map((l) => l.text).reverse()).toEqual([
      "Login berhasil",
      "Login di luar jadwal (Pagi 07:00-15:00)",
      "Shift dibuka dengan modal awal Rp200.000",
      "Kas keluar Rp15.000: Pembelian es batu",
      "Kas masuk Rp50.000: Tambah kembalian",
      "Permintaan void #1031 dikirim, alasan: Salah input. Menunggu persetujuan pemilik",
      "Menyetujui void #1031 (Rp8.000), alasan: Salah input",
      "Menolak void #1032, transaksi tetap aktif",
      "Shift ditutup. Kas fisik Rp235.000, saldo seharusnya Rp235.000. Sesuai.",
      "Logout",
    ]);
  });

  it("hanya hari ini dan terbaru di atas; login dan di luar jadwal pada detik yang sama berurutan", () => {
    const at = NOW.getTime();
    const rows = [row(1, "login", {}, at), row(2, "login_outside_schedule", { schedule: "Siang" }, at), row(3, "logout", {}, at - 26 * 3600_000), row(4, "logout", {}, at + 1000)];
    expect(auditLines(rows, TZ, NOW).map((l) => l.id)).toEqual(["a4", "a2", "a1"]);
  });
});
