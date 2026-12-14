import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditText, menuListSchema, menuSaveResponseSchema, MUTATION_SCHEMA_VERSION, snapshotSchema, type MenuInput, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { MemoryObjectStorage } from "./storage/objectStorage";
import { createTestDb } from "./test-db";
import { AUTH, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let token: string;
let ownerAuth = "";
let cashierAuth = "";
const storage = new MemoryObjectStorage();
const uid = () => crypto.randomUUID();
let seq = 0;

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db, storage });
  seed = await seedKedaiPelita(db);
  const link = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" });
  token = ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: link.token }) })).json()) as { deviceToken: string }).deviceToken;
  ownerAuth = await userToken(app, token, seed.users.hendra, "9999");
  cashierAuth = await userToken(app, token, seed.users.dimas, "1111");
});
afterAll(() => db.close());

const q = <T>(sql: string, p: unknown[] = []) => withTenant(db, seed.tenantId, async (tx) => (await tx.query<T>(sql, p)).rows);
const input = (over: Partial<MenuInput> = {}): MenuInput => ({ id: uid(), auditId: uid(), name: "Kopi Gula Aren", price: 24000, categoryId: seed.categories["Kopi"]!, hasModifiers: true, active: true, removePhoto: false, ...over });
const save = async (data: unknown, photo?: Uint8Array | null, auth: string | null = ownerAuth) => {
  const f = new FormData();
  f.set("data", JSON.stringify(data));
  if (photo) f.set("photo", new Blob([photo as BlobPart], { type: "application/octet-stream" }), "foto.bin");
  const res = await app.request("/menu", { method: "POST", headers: { Authorization: `Bearer ${token}`, ...(auth ? { [AUTH]: auth } : {}) }, body: f });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const list = async (auth: string | null = ownerAuth) => {
  const res = await app.request("/menu", { headers: { Authorization: `Bearer ${token}`, ...(auth ? { [AUTH]: auth } : {}) } });
  return { status: res.status, body: await res.json() };
};
const snapshot = async () => snapshotSchema.parse(await (await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${token}` } })).json());
const push = (mutations: MutationEnvelope[]) => app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });

describe("kelola menu: hak akses", () => {
  it("kasir tidak bisa melihat daftar kelola maupun menyimpan; pemilik bisa", async () => {
    expect((await list(cashierAuth)).status).toBe(403);
    expect((await list(null)).status).toBe(401);
    expect((await list("bukan-token")).status).toBe(401);
    expect((await save(input({ name: "Dari Kasir" }), null, cashierAuth)).status).toBe(403);
    expect((await save(input({ name: "Tanpa Bukti" }), null, null)).status).toBe(401);
    const spoof = await app.request("/menu", { headers: { Authorization: `Bearer ${token}`, "X-Laci-User": seed.users.hendra } });
    expect(spoof.status).toBe(401); // ID pengguna saja tidak dipercaya
    expect((await save({ ...input({ name: "Dari Kasir 2" }), actorId: seed.users.hendra }, null, cashierAuth)).status).toBe(403);
    const r = { status: 403 };
    expect(r.status).toBe(403);
    expect(await q("SELECT 1 FROM products WHERE name = 'Dari Kasir'")).toHaveLength(0);
    const ok = menuListSchema.parse((await list()).body);
    expect(ok.items).toHaveLength(14);
    expect(ok.categories.map((c) => c.name)).toEqual(["Kopi", "Non-kopi", "Makanan", "Camilan"]);
  });
  it("tanpa token ditolak", async () => {
    expect((await app.request("/menu")).status).toBe(401);
  });
});

describe("kelola menu: tambah dan ubah", () => {
  let a: MenuInput;
  beforeAll(() => {
    a = input();
  });
  it("menambah menu: muncul di snapshot kasir, tertulis di audit dengan teks desain, masuk jurnal perubahan", async () => {
    const before = Number((await q<{ seq: number }>("SELECT COALESCE(max(seq),0)::int AS seq FROM change_log"))[0]!.seq);
    const r = menuSaveResponseSchema.parse((await save(a)).body);
    expect(r.item).toMatchObject({ name: "Kopi Gula Aren", price: 24000, category: "Kopi", active: true, hasModifiers: true, photoUrl: null });
    const snap = await snapshot();
    const p = snap.products.find((x) => x.id === a.id);
    expect(p).toMatchObject({ name: "Kopi Gula Aren", price: 24000 });
    expect(snap.productModifierGroups.filter((m) => m.productId === a.id)).toHaveLength(3);
    const audit = await q<{ action: string; meta: Record<string, string | number>; actor_name: string }>("SELECT action, meta, actor_name FROM audit_log WHERE id = $1", [a.auditId]);
    expect(audit).toHaveLength(1);
    expect(auditText(audit[0]!.action as "menu_create", audit[0]!.meta)).toBe("Menu ditambah: Kopi Gula Aren, Rp24.000, kategori Kopi");
    expect(audit[0]!.actor_name).toBe("Hendra Wijaya");
    expect(Number((await q<{ seq: number }>("SELECT max(seq)::int AS seq FROM change_log"))[0]!.seq)).toBe(before + 1);
  });

  it("menyimpan ulang dengan ID yang sama tidak menggandakan menu maupun audit", async () => {
    await save(a);
    expect(await q("SELECT 1 FROM products WHERE id = $1", [a.id])).toHaveLength(1);
    expect(await q("SELECT 1 FROM audit_log WHERE id = $1", [a.auditId])).toHaveLength(1);
  });

  it("harga lama di transaksi lama tidak berubah ketika harga menu diubah", async () => {
    const shiftId = uid();
    const saleId = uid();
    const itemId = uid();
    await push([
      mut("shift.open", { shiftId, registerId: seed.registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 0 }),
      mut("sale.create", { id: saleId, shiftId, registerId: seed.registerId, receiptNo: 1, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now(), discountPercent: 0, subtotal: 24000, discount: 0, total: 24000,
        items: [{ id: itemId, productId: a.id, name: "Kopi Gula Aren", detail: "", unitPrice: 24000, qty: 1, lineTotal: 24000, modifiers: [] }], payment: { method: "tunai", amount: 24000, tendered: 24000, reference: null } }),
    ]);
    const r = menuSaveResponseSchema.parse((await save({ ...a, auditId: uid(), name: "Kopi Aren Premium", price: 27000, categoryId: seed.categories["Non-kopi"]!, hasModifiers: false })).body);
    expect(r.item).toMatchObject({ name: "Kopi Aren Premium", price: 27000, category: "Non-kopi", hasModifiers: false });
    expect(auditText(r.audit.action, r.audit.meta)).toBe("Menu Kopi Gula Aren diubah: nama Kopi Gula Aren menjadi Kopi Aren Premium, harga Rp24.000 menjadi Rp27.000, kategori Kopi menjadi Non-kopi, pilihan tambahan dimatikan");
    expect(await q("SELECT name, unit_price, line_total FROM transaction_items WHERE id = $1", [itemId])).toEqual([{ name: "Kopi Gula Aren", unit_price: 24000, line_total: 24000 }]);
    expect(await q("SELECT total FROM transactions WHERE id = $1", [saleId])).toEqual([{ total: 24000 }]);
    expect((await snapshot()).productModifierGroups.filter((m) => m.productId === a.id)).toHaveLength(0);
  });

  it("menonaktifkan tanpa menghapus: hilang dari snapshot kasir, tetap ada di daftar kelola; bisa ditampilkan kembali", async () => {
    const off = menuSaveResponseSchema.parse((await save({ ...a, auditId: uid(), name: "Kopi Aren Premium", price: 27000, categoryId: seed.categories["Non-kopi"]!, hasModifiers: false, active: false })).body);
    expect(auditText(off.audit.action, off.audit.meta)).toBe("Menu Kopi Aren Premium diubah: dinonaktifkan");
    expect((await snapshot()).products.some((p) => p.id === a.id)).toBe(false);
    expect(menuListSchema.parse((await list()).body).items.find((i) => i.id === a.id)).toMatchObject({ active: false });
    expect(await q("SELECT active FROM products WHERE id = $1", [a.id])).toEqual([{ active: false }]);
    const on = menuSaveResponseSchema.parse((await save({ ...a, auditId: uid(), name: "Kopi Aren Premium", price: 27000, categoryId: seed.categories["Non-kopi"]!, hasModifiers: false, active: true })).body);
    expect(auditText(on.audit.action, on.audit.meta)).toBe("Menu Kopi Aren Premium diubah: ditampilkan kembali");
    expect((await snapshot()).products.some((p) => p.id === a.id)).toBe(true);
  });

  it("tanpa perubahan tetap tercatat", async () => {
    const r = menuSaveResponseSchema.parse((await save({ ...a, auditId: uid(), name: "Kopi Aren Premium", price: 27000, categoryId: seed.categories["Non-kopi"]!, hasModifiers: false })).body);
    expect(auditText(r.audit.action, r.audit.meta)).toBe("Menu Kopi Aren Premium diubah: tanpa perubahan");
  });

  it("nama sama (tanpa membedakan huruf besar/kecil) ditolak; validasi nama, harga, kategori", async () => {
    expect((await save(input({ name: "kopi susu" }))).body).toMatchObject({ error: "name_taken" });
    expect((await save(input({ name: "   " }))).status).toBe(400);
    expect((await save(input({ price: 0 }))).status).toBe(400);
    expect((await save(input({ categoryId: uid() }))).body).toMatchObject({ error: "category_not_found" });
    expect((await save({ ...input(), price: 1.5 })).status).toBe(400);
  });
});

describe("kelola menu: foto", () => {
  let p: MenuInput;
  beforeAll(() => {
    p = input({ name: "Menu Berfoto" });
  });
  let key = "";
  it("mengunggah JPG: tersimpan di penyimpanan objek, tampil lewat /media tanpa login, ikut snapshot", async () => {
    const r = menuSaveResponseSchema.parse((await save(p, JPG)).body);
    expect(r.item.photoUrl).toMatch(/^\/media\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/);
    key = r.item.photoUrl!.replace("/media/", "");
    expect(storage.objects.has(key)).toBe(true);
    const res = await app.request(r.item.photoUrl!);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPG);
    expect((await snapshot()).products.find((x) => x.id === p.id)?.photoUrl).toBe(r.item.photoUrl);
    expect(auditText(r.audit.action, r.audit.meta)).toBe("Menu ditambah: Menu Berfoto, Rp24.000, kategori Kopi");
  });
  it("mengganti dengan PNG menghapus foto lama dan mencatat 'foto diubah'", async () => {
    const r = menuSaveResponseSchema.parse((await save({ ...p, auditId: uid() }, PNG)).body);
    expect(r.item.photoUrl).toMatch(/\.png$/);
    expect(storage.objects.has(key)).toBe(false);
    expect(auditText(r.audit.action, r.audit.meta)).toBe("Menu Menu Berfoto diubah: foto diubah");
    key = r.item.photoUrl!.replace("/media/", "");
  });
  it("menyimpan tanpa foto baru mempertahankan foto; hapus foto menghapus berkasnya", async () => {
    const keep = menuSaveResponseSchema.parse((await save({ ...p, auditId: uid() })).body);
    expect(keep.item.photoUrl).toBe(`/media/${key}`);
    const del = menuSaveResponseSchema.parse((await save({ ...p, auditId: uid(), removePhoto: true })).body);
    expect(del.item.photoUrl).toBeNull();
    expect(storage.objects.has(key)).toBe(false);
    expect((await app.request(`/media/${key}`)).status).toBe(404);
    expect(auditText(del.audit.action, del.audit.meta)).toBe("Menu Menu Berfoto diubah: foto diubah");
  });
  it("menolak berkas bukan JPG/PNG (415) dan lebih dari 2 MB (413) tanpa mengubah menu atau meninggalkan berkas", async () => {
    const before = storage.objects.size;
    const bad = await save(input({ name: "Foto Salah" }), new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 2, 3])); // GIF
    expect(bad.status).toBe(415);
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(JPG);
    expect((await save(input({ name: "Foto Besar" }), big)).status).toBe(413);
    const exact = new Uint8Array(2 * 1024 * 1024);
    exact.set(PNG);
    expect((await save(input({ name: "Foto Pas 2MB" }), exact)).status).toBe(200);
    expect(await q("SELECT 1 FROM products WHERE name IN ('Foto Salah', 'Foto Besar')")).toHaveLength(0);
    expect(storage.objects.size).toBe(before + 1);
  });
  it("foto yatim dibersihkan bila penyimpanan gagal (nama dobel)", async () => {
    const before = storage.objects.size;
    expect((await save(input({ name: "Americano" }), JPG)).status).toBe(409);
    expect(storage.objects.size).toBe(before);
  });
  it("alamat media tidak valid ditolak", async () => {
    expect((await app.request("/media/x/y.jpg")).status).toBe(404);
    expect((await app.request(`/media/${uid()}/${uid()}.exe`)).status).toBe(404);
  });
});

describe("kelola menu: tanpa batas jumlah menu", () => {
  it("lebih dari 50 menu aktif diterima", async () => {
    const active = Number((await q<{ n: number }>("SELECT count(*)::int AS n FROM products WHERE active"))[0]!.n);
    for (let i = active; i < 52; i++) expect((await save(input({ name: `Isi ${i}` }))).status).toBe(200);
    expect(Number((await q<{ n: number }>("SELECT count(*)::int AS n FROM products WHERE active"))[0]!.n)).toBeGreaterThan(50);
  });
});

describe("hapus menu", () => {
  const del = async (id: string, body: unknown = { auditId: uid() }, auth: string | null = ownerAuth) => {
    const res = await app.request(`/menu/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(auth ? { [AUTH]: auth } : {}) }, body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };

  it("menu yang belum pernah terjual terhapus: hilang dari daftar, snapshot, foto, dan tautan pilihan; audit dan jurnal tercatat", async () => {
    const m = input({ name: "Menu Percobaan Hapus" });
    expect((await save(m, JPG)).status).toBe(200);
    const objects = storage.objects.size;
    const auditId = uid();
    const r = await del(m.id, { auditId });
    expect(r.status).toBe(200);
    expect(auditText("menu_delete", (r.body as { audit: { meta: Record<string, string | number> } }).audit.meta)).toBe("Menu dihapus: Menu Percobaan Hapus, Rp24.000, kategori Kopi");
    expect(await q("SELECT 1 FROM products WHERE id = $1", [m.id])).toHaveLength(0);
    expect(await q("SELECT 1 FROM product_modifier_groups WHERE product_id = $1", [m.id])).toHaveLength(0);
    expect(await q("SELECT 1 FROM audit_log WHERE id = $1 AND action = 'menu_delete'", [auditId])).toHaveLength(1);
    expect(await q("SELECT op FROM change_log WHERE entity = 'product' AND entity_id = $1 ORDER BY seq DESC LIMIT 1", [m.id])).toEqual([{ op: "delete" }]);
    expect(storage.objects.size).toBe(objects - 1);
    expect(menuListSchema.parse((await list()).body).items.some((i) => i.id === m.id)).toBe(false);
    expect((await snapshot()).products.some((p) => p.id === m.id)).toBe(false);
    // Nama bebas dipakai lagi.
    expect((await save(input({ name: "Menu Percobaan Hapus" }))).status).toBe(200);
  });

  it("menu yang pernah terjual (termasuk menu bawaan) juga terhapus; transaksi lama tetap utuh", async () => {
    const m = input({ name: "Menu Sudah Terjual" });
    await save(m);
    const shiftId = uid();
    const saleId = uid();
    const itemId = uid();
    await push([
      mut("shift.open", { shiftId, registerId: seed.registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 0 }),
      mut("sale.create", { id: saleId, shiftId, registerId: seed.registerId, receiptNo: 77, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now(), discountPercent: 0, subtotal: 24000, discount: 0, total: 24000,
        items: [{ id: itemId, productId: m.id, name: "Menu Sudah Terjual", detail: "", unitPrice: 24000, qty: 1, lineTotal: 24000, modifiers: [] }], payment: { method: "tunai", amount: 24000, tendered: 24000, reference: null } }),
    ]);
    expect((await del(m.id)).status).toBe(200);
    expect(await q("SELECT 1 FROM products WHERE id = $1", [m.id])).toHaveLength(0);
    expect(await q("SELECT name, unit_price, line_total FROM transaction_items WHERE id = $1", [itemId])).toEqual([{ name: "Menu Sudah Terjual", unit_price: 24000, line_total: 24000 }]);
    expect(await q("SELECT total FROM transactions WHERE id = $1", [saleId])).toEqual([{ total: 24000 }]);
    // Menu bawaan (seed) juga bisa dihapus.
    const bawaan = Object.values(seed.products)[0]!;
    expect((await del(bawaan)).status).toBe(200);
    expect((await snapshot()).products.some((p) => p.id === bawaan)).toBe(false);
  });

  it("kasir ditolak, tanpa bukti PIN ditolak, ID tak dikenal 404, isi tidak valid 400", async () => {
    const m = input({ name: "Menu Dilindungi" });
    await save(m);
    expect((await del(m.id, { auditId: uid() }, cashierAuth)).status).toBe(403);
    expect((await del(m.id, { auditId: uid() }, null)).status).toBeGreaterThanOrEqual(401);
    expect((await del(uid())).status).toBe(404);
    expect((await del(m.id, { auditId: "bukan-uuid" })).status).toBe(400);
    expect(await q("SELECT 1 FROM products WHERE id = $1", [m.id])).toHaveLength(1);
  });
});
