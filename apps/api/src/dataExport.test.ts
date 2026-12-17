import { mkdtemp, readFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { runCommand } from "./cli/commands";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { columnsOf, csvCell, deleteTenantData, EXPORTS, exportTenantData } from "./provisioning/dataExport";
import { createCustomer } from "./provisioning/admin";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { MemoryObjectStorage } from "./storage/objectStorage";
import { createTestDb } from "./test-db";
import { userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let A: Awaited<ReturnType<typeof seedKedaiPelita>>;
let B: Awaited<ReturnType<typeof seedKedaiPelita>>;
let tmp = "";
const uid = () => crypto.randomUUID();
let seq = 0;
const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
const count = async (tenant: string, table: string) => withTenant(db, tenant, async (tx) => Number((await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n));

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db, limits: { devicePerMin: 1_000_000, pinPerMin: 1_000_000 } });
  A = await seedKedaiPelita(db);
  B = await seedKedaiPelita(db);
  tmp = await mkdtemp(join(tmpdir(), "laci-ekspor-"));
  // Tenant A: shift, dua penjualan (satu bernama berawalan "=" untuk uji rumus), kas, void; tenant B: satu penjualan.
  for (const [T, name] of [[A, "A"], [B, "B"]] as const) {
    const token = ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: (await linkDevice(db, { tenantId: T.tenantId, outletId: T.outletId, kind: "register", registerId: T.registerId, name })).token }) })).json()) as { deviceToken: string }).deviceToken;
    const shiftId = uid();
    const sale = (n: number, item: string) => ({ id: uid(), shiftId, registerId: T.registerId, receiptNo: n, cashierId: T.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now(), discountPercent: 0, subtotal: 10000, discount: 0, total: 10000, items: [{ id: uid(), productId: null, name: item, detail: "", unitPrice: 10000, qty: 1, lineTotal: 10000, modifiers: [{ groupName: "Ukuran", optionName: "Besar, \"jumbo\"", priceDelta: 0 }] }], payment: { method: "transfer", amount: 10000, tendered: null, reference: "TRF-1" } });
    const s1 = sale(1, "Kopi");
    const muts = [mut("shift.open", { shiftId, registerId: T.registerId, cashierId: T.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 50000 }), mut("sale.create", s1)];
    if (T === A) {
      muts.push(mut("sale.create", sale(2, "=HYPERLINK(\"http://x\")")), mut("cash.movement", { id: uid(), shiftId, registerId: T.registerId, direction: "out", amount: 5000, note: "Es batu", at: Date.now() }));
      muts.push(mut("void.request", { id: uid(), transactionId: s1.id, reason: "Salah", requestedBy: T.users.dimas, requestedByName: "Dimas Pratama", at: Date.now() }));
    }
    await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations: muts }) });
  }
  await userToken(app, ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: (await linkDevice(db, { tenantId: A.tenantId, outletId: A.outletId, kind: "owner", name: "HP" })).token }) })).json()) as { deviceToken: string }).deviceToken, A.users.hendra, "9999"); // menulis auth_tokens
}, 120_000);
afterAll(() => db.close());

describe("csv", () => {
  it("mengutip koma, kutip, baris baru, dan menetralkan rumus; angka negatif tidak diubah", () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("-5000")).toBe("-5000");
    expect(csvCell(null)).toBe("");
    expect(csvCell(new Date("2026-12-15T00:00:00Z"))).toBe("2026-12-15T00:00:00.000Z");
  });
  it("columnsOf menghasilkan nama kolom yang sama dengan hasil kueri untuk semua tabel ekspor", async () => {
    for (const e of EXPORTS) {
      const rows = (await db.query<Record<string, unknown>>(`${e.sql} LIMIT 1`, [A.tenantId])).rows;
      if (rows[0]) expect(columnsOf(e.sql), e.file).toEqual(Object.keys(rows[0]));
    }
  });
});

describe("ekspor", () => {
  it("menulis CSV, transaksi.json, dan manifest; hanya data tenant itu; tanpa rahasia; tercatat di audit penyedia", async () => {
    const dir = join(tmp, "a");
    const r = await exportTenantData(db, A.tenantId, dir);
    expect(r.counts.transaksi).toBe(2);
    expect(r.counts["item-transaksi"]).toBe(2);
    expect(r.counts.pengguna).toBeGreaterThan(0);
    const files = (await readdir(dir)).sort();
    expect(files).toEqual(expect.arrayContaining(["transaksi.csv", "transaksi.json", "manifest.json", "pengguna.csv", "menu.csv", "shift.csv", "audit.csv"]));
    const all = (await Promise.all(files.map((f) => readFile(join(dir, f), "utf8")))).join("\n");
    for (const secret of ["pin_hash", "pin_salt", "pin_secret", "token_hash", "argon2", "9999", "1111"]) expect(all).not.toContain(secret);
    expect(all).not.toContain(B.tenantId); // data tenant lain tidak ikut
    const tx = JSON.parse(await readFile(join(dir, "transaksi.json"), "utf8")) as { total: string; metode: string; item: { name: string; pilihan: { opsi: string }[] }[] }[];
    expect(tx).toHaveLength(2);
    expect(tx[0]).toMatchObject({ metode: "transfer" });
    expect(tx[0]!.item[0]!.pilihan[0]!.opsi).toBe('Besar, "jumbo"');
    expect(await readFile(join(dir, "transaksi.csv"), "utf8")).not.toMatch(/^=HYPERLINK/m); // sel rumus dinetralkan di CSV item
    expect(await readFile(join(dir, "item-transaksi.csv"), "utf8")).toContain("'=HYPERLINK");
    if (process.platform !== "win32") expect(((await stat(join(dir, "manifest.json"))).mode & 0o077)).toBe(0); // hanya pemilik berkas (Windows tidak punya izin POSIX)
    const log = (await db.query<{ action: string; tenant_name: string }>("SELECT action, tenant_name FROM provider_audit WHERE tenant_id = $1", [A.tenantId])).rows;
    expect(log.map((l) => l.action)).toContain("tenant_export");
  });
  it("menolak folder tujuan yang berisi; tenant tak dikenal ditolak", async () => {
    await expect(exportTenantData(db, A.tenantId, join(tmp, "a"))).rejects.toThrow(/tidak kosong/);
    await expect(exportTenantData(db, uid(), join(tmp, "x"))).rejects.toThrow(/tidak ditemukan/);
  });
  it("tenant kosong tetap menghasilkan CSV dengan header", async () => {
    const c = await createCustomer(db, { name: "Kosong", ownerName: "Pak Kosong", ownerPin: "2468" });
    const dir = join(tmp, "kosong");
    await exportTenantData(db, c.tenantId, dir);
    expect((await readFile(join(dir, "transaksi.csv"), "utf8")).split("\r\n")[0]).toContain("metode");
    expect((await readFile(join(dir, "menu.csv"), "utf8")).split("\r\n")[0]).toBe("id,category_id,name,price,barcode,sku,active,sort,photo_key");
  });
});

describe("hapus data", () => {
  it("nama salah, atau tanpa bendera ganda, tidak menghapus apa pun", async () => {
    await expect(deleteTenantData(db, A.tenantId, { confirmName: "kedai pelita" })).rejects.toThrow(/tidak cocok/);
    await expect(runCommand(db, "tenant:delete-data", ["--tenant", A.tenantId, "--konfirmasi-nama-tenant", "Kedai Pelita"], "http://x")).rejects.toThrow(/ya-hapus-permanen/);
    await expect(runCommand(db, "tenant:delete-data", ["--tenant", A.tenantId, "--ya-hapus-permanen"], "http://x")).rejects.toThrow(/konfirmasi-nama-tenant/);
    expect(await count(A.tenantId, "transactions")).toBe(2);
  });
  it("menghapus seluruh data tenant A beserta objek; tenant B utuh; audit penyedia tetap ada; pemicu pelindung menyala kembali", async () => {
    const storage = new MemoryObjectStorage();
    const key = `${A.tenantId}/${uid()}.png`;
    await storage.put(key, new Uint8Array([1]), "image/png");
    await withTenant(db, A.tenantId, (tx) => tx.query("UPDATE tenant_settings SET qris_key = $1 WHERE tenant_id = $2", [key, A.tenantId]).catch(() => undefined));
    await withTenant(db, A.tenantId, (tx) => tx.query("INSERT INTO tenant_settings (tenant_id, shop_name, qris_key) VALUES ($1,'Kedai Pelita',$2) ON CONFLICT (tenant_id) DO UPDATE SET qris_key = $2", [A.tenantId, key]));
    const bBefore = { tx: await count(B.tenantId, "transactions"), users: await count(B.tenantId, "users"), audit: await count(B.tenantId, "audit_log") };
    const out = await runCommand(db, "tenant:delete-data", ["--tenant", A.tenantId, "--konfirmasi-nama-tenant", "Kedai Pelita", "--ya-hapus-permanen"], "http://x", storage);
    expect(out).toContain("dihapus permanen");
    for (const t of ["tenants", "users", "shifts", "transactions", "transaction_items", "payments", "audit_log", "void_requests", "devices", "auth_tokens", "products", "outlets"]) {
      const n = Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t} WHERE ${t === "tenants" ? "id" : "tenant_id"} = $1`, [A.tenantId])).rows[0]!.n);
      expect(n, t).toBe(0);
    }
    expect(storage.objects.has(key)).toBe(false);
    expect({ tx: await count(B.tenantId, "transactions"), users: await count(B.tenantId, "users"), audit: await count(B.tenantId, "audit_log") }).toEqual(bBefore);
    const log = (await db.query<{ action: string; meta: { jumlahBaris: Record<string, number> } }>("SELECT action, meta FROM provider_audit WHERE tenant_id = $1 ORDER BY at", [A.tenantId])).rows;
    expect(log.map((l) => l.action)).toEqual(["tenant_export", "tenant_delete_data"]);
    expect(log[1]!.meta.jumlahBaris.transactions).toBe(2);
    // pemicu pelindung kembali menyala: transaksi tenant B tetap tidak bisa dihapus, audit tidak bisa diubah
    const asOwner = (sql: string) =>
      db.transaction(async (tx) => {
        await tx.query("SELECT set_config('app.tenant_id', $1, true)", [B.tenantId]);
        return tx.query(sql);
      });
    await expect(asOwner("DELETE FROM transactions")).rejects.toThrow();
    await expect(asOwner("UPDATE audit_log SET action = 'x'")).rejects.toThrow();
    await expect(db.query("DELETE FROM provider_audit")).rejects.toThrow();
    // peran aplikasi tidak dapat membaca audit penyedia
    await expect(withTenant(db, B.tenantId, (tx) => tx.query("SELECT * FROM provider_audit"))).rejects.toThrow();
  });
  it("tenant yang sudah dihapus tidak dapat dihapus lagi", async () => {
    await expect(deleteTenantData(db, A.tenantId, { confirmName: "Kedai Pelita" })).rejects.toThrow(/tidak ditemukan/);
  });
});
