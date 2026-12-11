import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { snapshotSchema, verifyPin } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { createCategory, createOutlet, createProduct, createRegister, createTenant, linkDevice, revokeDevice, seedKedaiPelita, unlockPin } from "./provisioning";
import { createTestDb } from "./test-db";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db });
  seed = await seedKedaiPelita(db);
});
afterAll(() => db.close());

const post = (path: string, body: unknown) =>
  app.request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function activate(kind: "register" | "owner" = "owner") {
  const link = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind, registerId: kind === "register" ? seed.registerId : undefined, name: "Perangkat uji" });
  const res = await post("/devices/activate", { token: link.token });
  return { link, res, body: (await res.json()) as { deviceToken: string } };
}

describe("data contoh Kedai Pelita", () => {
  it("memuat 3 pengguna, 14 produk, modifier Ukuran/Gula/Tambahan", async () => {
    const { body } = await activate();
    const snap = snapshotSchema.parse(await (await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${body.deviceToken}` } })).json());
    expect(snap.tenant.name).toBe("Kedai Pelita");
    expect(snap.users.map((u) => u.name).sort()).toEqual(["Dimas Pratama", "Hendra Wijaya", "Rina Lestari"]);
    expect(snap.products).toHaveLength(14);
    expect(snap.categories.map((c) => c.name)).toEqual(["Kopi", "Non-kopi", "Makanan", "Camilan"]);
    expect(snap.modifierGroups.map((g) => g.name)).toEqual(["Ukuran", "Gula", "Tambahan"]);
    expect(snap.modifierOptions.find((o) => o.name === "Besar")?.priceDelta).toBe(4000);
    expect(snap.productModifierGroups).toHaveLength(6 * 3);
    expect(snap.cursor).toBeGreaterThan(0);
    const dimas = snap.users.find((u) => u.name === "Dimas Pratama")!;
    expect(dimas.schedule).toEqual({ label: "Pagi 07:00–15:00", startMinute: 420, endMinute: 900 });
    expect(await verifyPin("1111", dimas.pinSalt, dimas.pinHash)).toBe(true);
    expect(snap.users.find((u) => u.role === "owner")?.schedule).toBeNull();
  });
});

describe("buka kunci PIN", () => {
  it("menandai waktu buka kunci yang muncul di snapshot", async () => {
    const { body } = await activate();
    const get = async () => snapshotSchema.parse(await (await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${body.deviceToken}` } })).json());
    expect((await get()).users.find((u) => u.id === seed.users.dimas)?.pinUnlockedAt).toBeNull();
    const before = Date.now();
    await unlockPin(db, seed.users.dimas);
    const at = (await get()).users.find((u) => u.id === seed.users.dimas)?.pinUnlockedAt;
    expect(at).toBeGreaterThanOrEqual(before - 1000);
  });
});

describe("isolasi tenant (RLS)", () => {
  it("tenant lain tidak terbaca dan tidak bisa ditulis", async () => {
    const other = await createTenant(db, { name: "Toko Lain" });
    const otherCat = await createCategory(db, { tenantId: other, name: "Rahasia" });
    await createProduct(db, { tenantId: other, categoryId: otherCat, name: "Produk Rahasia", price: 1000 });

    await withTenant(db, seed.tenantId, async (tx) => {
      const names = (await tx.query<{ name: string }>("SELECT name FROM products")).rows.map((r) => r.name);
      expect(names).not.toContain("Produk Rahasia");
      expect(names).toHaveLength(14);
      expect((await tx.query("SELECT 1 FROM tenants WHERE id = $1", [other])).rows).toHaveLength(0);
      expect((await tx.query("SELECT 1 FROM categories WHERE id = $1", [otherCat])).rows).toHaveLength(0);
    });

    await expect(
      withTenant(db, seed.tenantId, (tx) => tx.query("INSERT INTO categories (tenant_id, name) VALUES ($1, 'Curang')", [other])),
    ).rejects.toThrow(/row-level security/i);
    await withTenant(db, seed.tenantId, async (tx) => {
      const r = await tx.query("UPDATE products SET price = 1 WHERE tenant_id = $1 RETURNING id", [other]);
      expect(r.rows).toHaveLength(0);
    });
  });

  it("tanpa tenant terpasang tidak ada baris yang terlihat", async () => {
    await db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE laci_app");
      expect((await tx.query("SELECT 1 FROM products")).rows).toHaveLength(0);
      expect((await tx.query("SELECT 1 FROM users")).rows).toHaveLength(0);
    });
  });

  it("foreign key komposit menolak rujukan lintas tenant", async () => {
    const other = await createTenant(db, { name: "Toko Ketiga" });
    await expect(db.query("INSERT INTO products (tenant_id, category_id, name, price) VALUES ($1, $2, 'X', 1)", [other, Object.values(seed.categories)[0]])).rejects.toThrow();
  });
});

describe("aktivasi perangkat", () => {
  it("tautan hanya bisa dipakai sekali", async () => {
    const { link, res } = await activate();
    expect(res.status).toBe(200);
    const again = await post("/devices/activate", { token: link.token });
    expect(again.status).toBe(410);
    expect(await again.json()).toEqual({ error: "used" });
  });

  it("tautan kedaluwarsa ditolak dan tidak menghasilkan token", async () => {
    const link = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "Lama", ttlMinutes: -1 });
    const res = await post("/devices/activate", { token: link.token });
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({ error: "expired" });
  });

  it("token acak ditolak", async () => {
    expect((await post("/devices/activate", { token: "x".repeat(32) })).status).toBe(400);
    expect((await post("/devices/activate", {})).status).toBe(400);
  });

  it("token perangkat yang dicabut ditolak", async () => {
    const { link, body } = await activate();
    const auth = { headers: { Authorization: `Bearer ${body.deviceToken}` } };
    expect((await app.request("/sync/snapshot", auth)).status).toBe(200);
    await revokeDevice(db, link.deviceId);
    expect((await app.request("/sync/snapshot", auth)).status).toBe(401);
  });

  it("tanpa token atau token salah mendapat 401", async () => {
    expect((await app.request("/sync/snapshot")).status).toBe(401);
    expect((await app.request("/sync/snapshot", { headers: { Authorization: "Bearer salah" } })).status).toBe(401);
  });
});

describe("batas paket Gratis", () => {
  it("1 perangkat laci per outlet, HP pemilik tidak dihitung", async () => {
    const t = await createTenant(db, { name: "Warung Gratis", plan: "free" });
    const o = await createOutlet(db, { tenantId: t, name: "Warung", code: "WRG" });
    const r = await createRegister(db, { tenantId: t, outletId: o, name: "Laci 1", code: "L1" });
    const r2 = await createRegister(db, { tenantId: t, outletId: o, name: "Laci 2", code: "L2" });
    await linkDevice(db, { tenantId: t, outletId: o, kind: "register", registerId: r, name: "Tablet 1" });
    await expect(linkDevice(db, { tenantId: t, outletId: o, kind: "register", registerId: r2, name: "Tablet 2" })).rejects.toThrow(/Batas paket/);
    await expect(linkDevice(db, { tenantId: t, outletId: o, kind: "owner", name: "HP pemilik 1" })).resolves.toBeTruthy();
    await expect(linkDevice(db, { tenantId: t, outletId: o, kind: "owner", name: "HP pemilik 2" })).resolves.toBeTruthy();
  });

  it("satu laci hanya satu perangkat aktif", async () => {
    const t = await createTenant(db, { name: "Toko Usaha", plan: "usaha" });
    const o = await createOutlet(db, { tenantId: t, name: "Toko", code: "TKO" });
    const r = await createRegister(db, { tenantId: t, outletId: o, name: "Laci 1", code: "L1" });
    await linkDevice(db, { tenantId: t, outletId: o, kind: "register", registerId: r, name: "A" });
    await expect(linkDevice(db, { tenantId: t, outletId: o, kind: "register", registerId: r, name: "B" })).rejects.toThrow();
  });

  it("maksimal 50 produk", async () => {
    const t = await createTenant(db, { name: "Warung 50", plan: "free" });
    const c = await createCategory(db, { tenantId: t, name: "Umum" });
    for (let i = 0; i < 50; i++) await createProduct(db, { tenantId: t, categoryId: c, name: `P${i}`, price: 1000 });
    await expect(createProduct(db, { tenantId: t, categoryId: c, name: "P51", price: 1000 })).rejects.toThrow(/Batas paket/);
  });
});
