import { formatRupiah } from "./money";

/** Aksi audit. Teks Indonesia dirender dari templat ini agar log lama tetap terbaca bila templat disempurnakan. */
export type AuditAction =
  | "login"
  | "login_outside_schedule"
  | "logout"
  | "shift_open"
  | "shift_close"
  | "cash_in"
  | "cash_out"
  | "void_request"
  | "void_approve"
  | "void_reject"
  | "menu_create"
  | "menu_update"
  | "menu_delete"
  | "user_create"
  | "user_update"
  | "pin_unlock"
  | "settings_update"
  | "recovery_code_create"
  | "recovery_code_regenerate"
  | "owner_pin_recover"
  | "owner_pin_reset_provider"
  | "sale_review";

export type AuditMeta = Record<string, string | number | null | undefined>;

export function auditText(action: AuditAction, m: AuditMeta = {}): string {
  switch (action) {
    case "login":
      return "Login berhasil";
    case "login_outside_schedule":
      return `Login di luar jadwal (${m.schedule})`;
    case "logout":
      return "Logout";
    case "shift_open":
      return `Shift dibuka dengan modal awal ${formatRupiah(Number(m.modal))}`;
    case "shift_close":
      return `Shift ditutup. Kas fisik ${formatRupiah(Number(m.counted))}, saldo seharusnya ${formatRupiah(Number(m.expected))}. ${m.diffText}`;
    case "cash_in":
      return `Kas masuk ${formatRupiah(Number(m.amount))}: ${m.note}`;
    case "cash_out":
      return `Kas keluar ${formatRupiah(Number(m.amount))}: ${m.note}`;
    case "void_request":
      return `Permintaan void ${m.receipt} dikirim, alasan: ${m.reason}. Menunggu persetujuan pemilik`;
    case "void_approve":
      return `Menyetujui void ${m.receipt} (${formatRupiah(Number(m.total))}), alasan: ${m.reason}`;
    case "void_reject":
      return `Menolak void ${m.receipt}, transaksi tetap aktif`;
    case "menu_create":
      return `Menu ditambah: ${m.name}, ${formatRupiah(Number(m.price))}, kategori ${m.category}`;
    case "menu_update":
      return `Menu ${m.name} diubah: ${m.changes ? m.changes : "tanpa perubahan"}`;
    case "menu_delete":
      return `Menu dihapus: ${m.name}, ${formatRupiah(Number(m.price))}, kategori ${m.category}`;
    case "user_create":
      return `Pengguna ditambah: ${m.name} (${m.role}, ${m.schedule})`;
    case "user_update":
      return `Pengguna ${m.name} diubah: ${m.changes ? m.changes : "tanpa perubahan"}`;
    case "pin_unlock":
      return `PIN ${m.name} dibuka kuncinya`;
    case "recovery_code_create":
      return "Kode pemulihan PIN pemilik dibuat";
    case "recovery_code_regenerate":
      return "Kode pemulihan PIN pemilik dibuat ulang";
    case "owner_pin_recover":
      return "PIN pemilik dipulihkan dengan kode pemulihan";
    case "owner_pin_reset_provider":
      return "PIN pemilik diatur ulang oleh penyedia";
    case "sale_review":
      return m.reason === "shift_closed"
        ? `Penjualan ${m.receipt} (${formatRupiah(Number(m.total))}) diterima setelah shiftnya ditutup, perlu ditinjau`
        : `Penjualan ${m.receipt} (${formatRupiah(Number(m.total))}) diterima tanpa shift yang dikenal, perlu ditinjau`;
    case "settings_update":
      return `Pengaturan gerai diubah: ${m.changes ? m.changes : "tanpa perubahan"}`;
  }
}
