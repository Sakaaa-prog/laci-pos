import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditText, settingsSaveResponseSchema, snapshotSchema } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { MemoryObjectStorage } from "./storage/objectStorage";
import { createTestDb } from "./test-db";
import { AUTH, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let storage: MemoryObjectStorage;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let regDev = "";
let ownerAuth = "";
let cashierAuth = "";
const activate = async (token: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })).json()) as { deviceToken: string }).deviceToken;
const q = <T>(sql: string, p: unknown[] = []) => withTenant(db, seed.tenantId, async (tx) => (await tx.query<T>(sql, p)).rows);

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const base = { shopName: "Kedai Pelita", address: "Jl. Perintis 12", phone: "0411 555 0123", footer: "Terima kasih", paperWidth: 58, bank: "BCA", accountNo: "1234567890", accountName: "Kedai Pelita" };
const put = (data: Record<string, unknown>, file: Uint8Array | null = null, auth: string | null = ownerAuth, device = regDev) => {
  const form = new FormData();
  form.set("data", JSON.stringify({ auditId: crypto.randomUUID(), ...base, ...data }));
  if (file) form.set("qris", new File([file as BlobPart], "qris.png"));
  return app.request("/settings", { method: "PUT", headers: { Authorization: `Bearer ${device}`, ...(auth ? { [AUTH]: auth } : {}) }, body: form });
};
const get = (device = regDev) => app.request("/settings", { headers: { Authorization: `Bearer ${device}` } });

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  storage = new MemoryObjectStorage();
  app = createApp({ db, storage });
  seed = await seedKedaiPelita(db);
  regDev = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" })).token);
  ownerAuth = await userToken(app, regDev, seed.users.hendra, "9999");
  cashierAuth = await userToken(app, regDev, seed.users.dimas, "1111");
});
afterAll(() => db.close());

describe("pengaturan gerai", () => {
  it("bawaan: nama gerai dari tenant, sisanya kosong, dapat dibaca kasir dan ikut snapshot", async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ shopName: "Kedai Pelita", address: "", footer: "Terima kasih", paperWidth: 58, bank: "", accountNo: "", qrisUrl: null });
    const snap = snapshotSchema.parse(await (await app.request("/sync/snapshot", { headers: { Authorization: `Bearer ${regDev}` } })).json());
    expect(snap.settings?.shopName).toBe("Kedai Pelita");
    expect((await app.request("/settings")).status).toBe(401);
  });

  it("hanya pemilik dengan bukti PIN yang boleh menyimpan", async () => {
    expect((await put({}, null, null)).status).toBe(401);
    expect((await put({}, null, cashierAuth)).status).toBe(403);
    expect(await q("SELECT 1 FROM tenant_settings")).toHaveLength(0);
  });

  it("validasi memakai teks desain", async () => {
    const msg = async (patch: Record<string, unknown>) => ((await (await put(patch)).json()) as { message: string }).message;
    expect(await msg({ shopName: "  " })).toBe("Isi nama gerai.");
    expect(await msg({ bank: "" })).toBe("Isi nama bank.");
    expect(await msg({ accountNo: "123" })).toBe("Nomor rekening hanya angka, 5 sampai 20 digit.");
    expect(await msg({ accountNo: "12 345 678" })).toBe("Nomor rekening hanya angka, 5 sampai 20 digit.");
    expect(await msg({ accountName: " " })).toBe("Isi nama pemilik rekening.");
    expect((await put({ paperWidth: 70 })).status).toBe(400);
    expect(await q("SELECT 1 FROM tenant_settings")).toHaveLength(0);
  });

  it("simpan: tersimpan, terbaca semua perangkat, audit dimasker tanpa isi QRIS", async () => {
    const r = await put({ shopName: " Kopi Laci ", paperWidth: 80 }, PNG);
    expect(r.status).toBe(200);
    const body = settingsSaveResponseSchema.parse(await r.json());
    expect(body.settings).toMatchObject({ shopName: "Kopi Laci", paperWidth: 80, bank: "BCA", accountNo: "1234567890" });
    expect(body.settings.qrisUrl).toMatch(/^\/media\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/);
    expect(await (await get()).json()).toMatchObject({ shopName: "Kopi Laci", paperWidth: 80 });
    const audit = await q<{ action: string; meta: { changes: string }; actor_name: string }>("SELECT action, meta, actor_name FROM audit_log WHERE action = 'settings_update'");
    expect(audit).toHaveLength(1);
    const text = auditText("settings_update", audit[0]!.meta);
    expect(text).toContain("Pengaturan gerai diubah: nama gerai Kedai Pelita menjadi Kopi Laci");
    expect(text).toContain("lebar struk 58 mm menjadi 80 mm");
    expect(text).toContain("rekening transfer diubah (BCA ••••7890)");
    expect(text).toContain("kode QRIS diganti");
    expect(JSON.stringify(audit)).not.toContain("1234567890");
    expect(JSON.stringify(audit)).not.toMatch(/media|\.png/);
    // gambar dapat diambil lewat rute media yang sama dengan foto menu
    const media = await app.request(body.settings.qrisUrl!);
    expect(media.status).toBe(200);
    expect(media.headers.get("content-type")).toBe("image/png");
  });

  it("QRIS: jenis dari isi (bukan ekstensi), maksimal 2 MB, ganti menghapus gambar lama, hapus berfungsi", async () => {
    expect((await put({}, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]))).status).toBe(415);
    expect(((await (await put({}, new TextEncoder().encode("<svg></svg>"))).json()) as { message: string }).message).toBe("Foto harus berformat JPG atau PNG.");
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(PNG);
    const tooBig = await put({}, big);
    expect(tooBig.status).toBe(413);
    expect(((await tooBig.json()) as { message: string }).message).toBe("Ukuran foto maksimal 2 MB.");
    const before = (await (await get()).json()) as { qrisUrl: string };
    const keysBefore = [...storage.objects.keys()];
    const r = settingsSaveResponseSchema.parse(await (await put({}, JPG)).json());
    expect(r.settings.qrisUrl).toMatch(/\.jpg$/);
    expect(storage.objects.has(before.qrisUrl.replace("/media/", ""))).toBe(false);
    expect(keysBefore).toHaveLength(1);
    expect([...storage.objects.keys()]).toHaveLength(1);
    const removed = settingsSaveResponseSchema.parse(await (await put({ removeQris: true })).json());
    expect(removed.settings.qrisUrl).toBeNull();
    expect(storage.objects.size).toBe(0);
    const texts = (await q<{ meta: { changes: string } }>("SELECT meta FROM audit_log WHERE action = 'settings_update' ORDER BY at")).map((a) => auditText("settings_update", a.meta));
    expect(texts.at(-1)).toBe("Pengaturan gerai diubah: QRIS dihapus");
  });

  it("transaksi basis data gagal setelah unggah: objek QRIS baru dihapus, QRIS lama dan baris pengaturan tetap", async () => {
    const ok = settingsSaveResponseSchema.parse(await (await put({}, PNG)).json());
    const keepKey = ok.settings.qrisUrl!.replace("/media/", "");
    const keysBefore = [...storage.objects.keys()].sort();
    expect(keysBefore).toEqual([keepKey]);
    const rowBefore = await q("SELECT shop_name, footer, qris_key FROM tenant_settings");
    await db.query("CREATE FUNCTION uji_gagal() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'gagal sengaja'; END $$");
    await db.query("CREATE TRIGGER uji_gagal BEFORE INSERT OR UPDATE ON tenant_settings FOR EACH ROW EXECUTE FUNCTION uji_gagal()");
    try {
      const r = await put({ footer: "Tidak boleh tersimpan" }, JPG);
      expect(r.status).toBeGreaterThanOrEqual(500);
      expect([...storage.objects.keys()].sort()).toEqual(keysBefore); // objek yang baru diunggah sudah dihapus, yang lama utuh
      expect(await q("SELECT shop_name, footer, qris_key FROM tenant_settings")).toEqual(rowBefore);
      expect(await q("SELECT 1 FROM audit_log WHERE action = 'settings_update' AND meta->>'changes' LIKE '%Tidak boleh%'")).toHaveLength(0);
    } finally {
      await db.query("DROP TRIGGER uji_gagal ON tenant_settings");
      await db.query("DROP FUNCTION uji_gagal()");
    }
    // pulih: simpan berikutnya berjalan normal
    expect((await put({}, PNG)).status).toBe(200);
    expect(storage.objects.size).toBe(1);
  });

  it("rekening boleh dikosongkan seluruhnya dan dicatat 'rekening transfer dihapus'", async () => {
    const r = await put({ bank: "", accountNo: "", accountName: "" });
    expect(r.status).toBe(200);
    const last = (await q<{ meta: { changes: string } }>("SELECT meta FROM audit_log WHERE action = 'settings_update' ORDER BY at DESC, id LIMIT 1"))[0]!;
    expect(last.meta.changes).toBe("rekening transfer dihapus");
  });

  it("audit ID yang sama tidak menggandakan baris audit", async () => {
    const auditId = crypto.randomUUID();
    await put({ auditId, footer: "Sampai jumpa" });
    await put({ auditId, footer: "Sampai jumpa" });
    expect(await q("SELECT 1 FROM audit_log WHERE id = $1", [auditId])).toHaveLength(1);
  });

  it("tenant lain tidak melihat atau mengubah pengaturan ini (RLS)", async () => {
    const other = await seedKedaiPelita(db);
    const rows = await withTenant(db, other.tenantId, async (tx) => (await tx.query("SELECT * FROM tenant_settings")).rows);
    expect(rows).toHaveLength(0);
  });
});
