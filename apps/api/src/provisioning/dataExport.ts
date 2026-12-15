import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { SqlRunner } from "../db/sql";
import type { ObjectStorage } from "../storage/objectStorage";

/**
 * Ekspor dan hapus seluruh data satu pelanggan (alat penyedia, lewat CLI). Berjalan sebagai pemilik skema dengan `app.tenant_id` terpasang
 * (setiap kueri juga menyaring `tenant_id` sendiri karena pemilik skema yang superuser melewati RLS). Rahasia tidak pernah diekspor: hash PIN, rahasia PIN,
 * kode pemulihan, hash token perangkat, dan langganan push tidak dipilih. Setiap ekspor dan penghapusan dicatat di `provider_audit`.
 */

type Row = Record<string, unknown>;

/** Tabel yang diekspor ke CSV: nama berkas, kueri (kolom dipilih eksplisit; tidak ada `SELECT *` pada tabel yang menyimpan rahasia). */
export const EXPORTS: { file: string; sql: string }[] = [
  { file: "gerai", sql: "SELECT o.id, o.name, o.code, o.timezone, o.address FROM outlets o WHERE o.tenant_id = $1 ORDER BY o.code" },
  { file: "laci", sql: "SELECT id, outlet_id, name, code FROM registers WHERE tenant_id = $1 ORDER BY code" },
  { file: "perangkat", sql: "SELECT id, outlet_id, register_id, kind, name, activated_at, last_seen_at, revoked_at, created_at FROM devices WHERE tenant_id = $1 ORDER BY created_at" },
  {
    file: "pengguna",
    sql: `SELECT u.id, u.name, u.role, u.active, s.label AS jadwal, s.start_minute, s.end_minute
            FROM users u LEFT JOIN work_schedules s ON s.user_id = u.id AND s.tenant_id = u.tenant_id WHERE u.tenant_id = $1 ORDER BY u.role, u.name`,
  },
  { file: "kategori", sql: "SELECT id, name, sort FROM categories WHERE tenant_id = $1 ORDER BY sort, name" },
  { file: "menu", sql: "SELECT id, category_id, name, price, barcode, sku, active, sort, photo_key FROM products WHERE tenant_id = $1 ORDER BY sort, name" },
  { file: "grup-pilihan", sql: "SELECT id, name, selection, required, sort FROM modifier_groups WHERE tenant_id = $1 ORDER BY sort" },
  { file: "opsi-pilihan", sql: "SELECT id, group_id, name, price_delta, is_default, sort FROM modifier_options WHERE tenant_id = $1 ORDER BY sort" },
  { file: "shift", sql: "SELECT id, outlet_id, register_id, cashier_id, cashier_name, label, opened_at, closed_at, opening_cash, expected_cash, counted_cash, variance, conflict FROM shifts WHERE tenant_id = $1 ORDER BY opened_at" },
  { file: "kas-masuk-keluar", sql: "SELECT id, shift_id, direction, amount, note, at FROM cash_movements WHERE tenant_id = $1 ORDER BY at" },
  {
    file: "transaksi",
    sql: `SELECT t.id, t.outlet_id, t.register_id, t.shift_id, t.receipt_no, t.cashier_id, t.cashier_name, t.client_created_at AS waktu, t.business_date AS tanggal_bisnis,
                 t.subtotal, t.discount_percent, t.discount, t.total, t.status, t.voided_at, t.flags,
                 p.method AS metode, p.amount AS dibayar, p.tendered AS uang_diterima, p.reference AS referensi, p.confirmed_by_name AS dikonfirmasi_oleh
            FROM transactions t LEFT JOIN payments p ON p.transaction_id = t.id AND p.tenant_id = t.tenant_id WHERE t.tenant_id = $1 ORDER BY t.client_created_at, t.receipt_no`,
  },
  { file: "item-transaksi", sql: "SELECT i.id, i.transaction_id, i.product_id, i.name, i.detail, i.unit_price, i.qty, i.line_total FROM transaction_items i WHERE i.tenant_id = $1 ORDER BY i.transaction_id, i.id" },
  { file: "pilihan-item", sql: "SELECT m.item_id, m.group_name, m.option_name, m.price_delta FROM transaction_item_modifiers m WHERE m.tenant_id = $1 ORDER BY m.item_id, m.id" },
  { file: "void", sql: "SELECT id, transaction_id, reason, status, requested_by_name, requested_at, decided_by_name, decided_at FROM void_requests WHERE tenant_id = $1 ORDER BY requested_at" },
  { file: "audit", sql: "SELECT id, at, actor_id, actor_name, action, meta, device_id FROM audit_log WHERE tenant_id = $1 ORDER BY at, id" },
  { file: "pengaturan-gerai", sql: "SELECT shop_name, address, phone, footer, paper_width, bank, account_no, account_name, qris_key FROM tenant_settings WHERE tenant_id = $1" },
];

/** Sel CSV: kutip bila perlu; sel teks yang diawali = + - @ diberi tanda kutip tunggal agar tidak dijalankan sebagai rumus oleh aplikasi spreadsheet. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(rows: Row[], columns: string[]): string {
  return [columns.join(","), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(","))].join("\r\n") + "\r\n";
}

/**
 * Pasang `app.tenant_id` pada transaksi pemilik skema tanpa berganti peran. RLS TIDAK diandalkan: pemilik skema yang superuser melewatinya,
 * jadi setiap kueri di berkas ini menyaring `tenant_id` sendiri.
 */
async function scoped<T>(db: SqlRunner, tenantId: string, fn: (tx: SqlRunner) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    return fn(tx);
  });
}

const tenantOf = async (tx: SqlRunner, tenantId: string) => {
  const t = (await tx.query<{ id: string; name: string; status: string; created_at: Date }>("SELECT id, name, status, created_at FROM tenants WHERE id = $1", [tenantId])).rows[0];
  if (!t) throw new Error("Pelanggan tidak ditemukan.");
  return t;
};

const audit = (tx: SqlRunner, tenantId: string, tenantName: string, action: string, meta: unknown) =>
  tx.query("INSERT INTO provider_audit (tenant_id, tenant_name, action, meta) VALUES ($1,$2,$3,$4)", [tenantId, tenantName, action, JSON.stringify(meta)]);

export interface ExportResult {
  dir: string;
  counts: Record<string, number>;
}

/** Ekspor seluruh data pelanggan ke `dir` (harus belum ada atau kosong): satu CSV per tabel, `transaksi.json` (transaksi lengkap dengan item dan pembayaran), dan `manifest.json`. */
export async function exportTenantData(db: SqlRunner, tenantId: string, dir: string): Promise<ExportResult> {
  try {
    if ((await readdir(dir)).length) throw new Error(`Folder tujuan tidak kosong: ${dir}`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const data = await scoped(db, tenantId, async (tx) => {
    const tenant = await tenantOf(tx, tenantId);
    const tables: { file: string; rows: Row[]; columns: string[] }[] = [];
    for (const e of EXPORTS) {
      const rows = (await tx.query<Row>(e.sql, [tenantId])).rows;
      tables.push({ file: e.file, rows, columns: rows[0] ? Object.keys(rows[0]) : columnsOf(e.sql) });
    }
    return { tenant, tables };
  });
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const counts: Record<string, number> = {};
  const byFile = new Map(data.tables.map((t) => [t.file, t]));
  for (const t of data.tables) {
    counts[t.file] = t.rows.length;
    await writeFile(join(dir, `${t.file}.csv`), toCsv(t.rows, t.columns), { mode: 0o600 });
  }
  // Transaksi lengkap (JSON): item dan pilihan bersarang, pembayaran di dalam transaksi.
  const mods = new Map<string, Row[]>();
  for (const m of byFile.get("pilihan-item")!.rows) (mods.get(String(m.item_id)) ?? mods.set(String(m.item_id), []).get(String(m.item_id))!).push({ grup: m.group_name, opsi: m.option_name, selisihHarga: m.price_delta });
  const items = new Map<string, Row[]>();
  for (const i of byFile.get("item-transaksi")!.rows) (items.get(String(i.transaction_id)) ?? items.set(String(i.transaction_id), []).get(String(i.transaction_id))!).push({ ...i, pilihan: mods.get(String(i.id)) ?? [] });
  const full = byFile.get("transaksi")!.rows.map((t) => ({ ...t, item: items.get(String(t.id)) ?? [] }));
  await writeFile(join(dir, "transaksi.json"), JSON.stringify(full, null, 2), { mode: 0o600 });
  const manifest = { pelanggan: { id: data.tenant.id, nama: data.tenant.name, status: data.tenant.status }, diekspor: new Date().toISOString(), jumlahBaris: counts, catatan: "PIN, hash PIN, kode pemulihan, dan token perangkat tidak diekspor." };
  await writeFile(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  await scoped(db, tenantId, (tx) => audit(tx, tenantId, data.tenant.name, "tenant_export", { jumlahBaris: counts }));
  return { dir, counts };
}

/** Nama kolom dari daftar SELECT sederhana (dipakai hanya bila tabel kosong sehingga CSV tetap punya header). */
export function columnsOf(sql: string): string[] {
  const list = sql.replace(/\s+/g, " ").match(/^SELECT (.*?) FROM /i)?.[1] ?? "";
  const cols: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      cols.push(cur);
      cur = "";
    } else cur += ch;
  }
  cols.push(cur);
  return cols.map((c) => c.trim().split(/\s+AS\s+/i).pop()!.split(".").pop()!.trim());
}

/** Urutan hapus: anak lebih dulu. Daftar dicek terhadap `information_schema` agar tabel baru bertenant tidak terlewat. */
const DELETE_ORDER = [
  "transaction_item_modifiers", "transaction_items", "payments", "void_requests", "cash_movements", "transactions", "shifts",
  "auth_tokens", "push_subscriptions", "owner_recovery_codes", "recovery_lockouts", "audit_log", "applied_mutations", "device_activations", "devices",
  "product_modifier_groups", "modifier_options", "modifier_groups", "products", "categories", "work_schedules", "user_outlets", "users", "registers", "outlets",
  "tenant_settings", "tenant_counters", "change_log",
];
/** Pemicu yang menolak hapus (transaksi tidak dihapus, audit hanya-tambah, void dijaga); dimatikan hanya di dalam transaksi penghapusan lalu dinyalakan lagi. */
const GUARDS: [string, string][] = [["transactions", "transactions_no_delete"], ["audit_log", "audit_no_update"], ["void_requests", "void_requests_guard"]];

export interface DeleteResult {
  deleted: Record<string, number>;
  objectsDeleted: number;
  objectErrors: number;
}

/**
 * Hapus SELURUH data pelanggan secara permanen. Wajib `confirmName` sama persis dengan nama pelanggan. Satu transaksi: gagal berarti tidak ada yang terhapus.
 * Catatan di `provider_audit` (nama, jumlah baris) tetap ada. Foto menu dan QRIS di penyimpanan objek ikut dihapus bila `storage` diberikan.
 */
export async function deleteTenantData(db: SqlRunner, tenantId: string, a: { confirmName: string; storage?: ObjectStorage }): Promise<DeleteResult> {
  const keys: string[] = [];
  const deleted: Record<string, number> = {};
  await scoped(db, tenantId, async (tx) => {
    const tenant = await tenantOf(tx, tenantId);
    if (a.confirmName !== tenant.name) throw new Error(`Konfirmasi nama tidak cocok. Ketik nama pelanggan persis: "${tenant.name}".`);
    const known = new Set([...DELETE_ORDER, "tenants"]);
    const tables = (await tx.query<{ table_name: string }>("SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'tenant_id' AND table_name <> 'provider_audit'")).rows.map((r) => r.table_name);
    const unknown = tables.filter((t) => !known.has(t));
    if (unknown.length) throw new Error(`Tabel bertenant belum ada di daftar hapus: ${unknown.join(", ")}. Perbarui dataExport.ts.`);
    keys.push(...(await tx.query<{ k: string }>("SELECT photo_key AS k FROM products WHERE tenant_id = $1 AND photo_key IS NOT NULL UNION SELECT qris_key FROM tenant_settings WHERE tenant_id = $1 AND qris_key IS NOT NULL", [tenantId])).rows.map((r) => r.k));
    for (const [t, g] of GUARDS) await tx.exec(`ALTER TABLE ${t} DISABLE TRIGGER ${g}`);
    for (const t of DELETE_ORDER) {
      if (!tables.includes(t)) continue;
      deleted[t] = (await tx.query(`DELETE FROM ${t} WHERE tenant_id = $1 RETURNING 1`, [tenantId])).rows.length;
    }
    deleted.tenants = (await tx.query("DELETE FROM tenants WHERE id = $1 RETURNING 1", [tenantId])).rows.length;
    for (const [t, g] of GUARDS) await tx.exec(`ALTER TABLE ${t} ENABLE TRIGGER ${g}`);
    // Pastikan tidak ada baris tersisa di tabel mana pun.
    for (const t of tables) {
      const left = Number((await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t} WHERE tenant_id = $1`, [tenantId])).rows[0]!.n);
      if (left) throw new Error(`Penghapusan tidak lengkap: ${t} masih berisi ${left} baris. Tidak ada yang dihapus.`);
    }
    await audit(tx, tenantId, tenant.name, "tenant_delete_data", { jumlahBaris: deleted, objekDiminta: keys.length });
  });
  let objectsDeleted = 0;
  let objectErrors = 0;
  if (a.storage) {
    for (const k of keys) {
      try {
        await a.storage.delete(k);
        objectsDeleted++;
      } catch {
        objectErrors++;
      }
    }
  }
  return { deleted, objectsDeleted, objectErrors };
}
