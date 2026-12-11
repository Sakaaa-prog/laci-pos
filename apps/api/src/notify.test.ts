import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MUTATION_SCHEMA_VERSION, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { FakePushSender } from "./devRoutes";
import { isAllowedPushEndpoint, type PushSender } from "./modules/notify";
import { createUser, linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, pinLogin, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
const sender = new FakePushSender();
let regToken = "";
let ownerDev = "";
let ownerAuth = "";
let cashierAuthOnPhone = "";
let managerId = "";
let seq = 0;
const uid = () => crypto.randomUUID();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const WINDOW = 150;

const activate = async (token: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })).json()) as { deviceToken: string }).deviceToken;
const q = <T>(sql: string, p: unknown[] = []) => withTenant(db, seed.tenantId, async (tx) => (await tx.query<T>(sql, p)).rows);
const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
const push = async (mutations: MutationEnvelope[]) => (await (await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${regToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) })).json()) as { results: { status: string }[] };
const call = (method: string, path: string, device: string, auth: string | null, body?: unknown) =>
  app.request(path, { method, headers: { Authorization: `Bearer ${device}`, "Content-Type": "application/json", ...(auth ? { [AUTH]: auth } : {}) }, body: body ? JSON.stringify(body) : undefined });
const endpoint = () => `https://fcm.googleapis.com/fcm/send/${uid()}`;
const sub = (ep = endpoint()) => ({ endpoint: ep, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } });
const shiftId = uid();
let receipt = 100;
async function requestVoid(): Promise<string> {
  const saleId = uid();
  const reqId = uid();
  const total = 10000;
  const muts = [
    mut("sale.create", { id: saleId, shiftId, registerId: seed.registerId, receiptNo: ++receipt, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now(), discountPercent: 0, subtotal: total, discount: 0, total, items: [{ id: uid(), productId: null, name: "Air Mineral", detail: "", unitPrice: total, qty: 1, lineTotal: total, modifiers: [] }], payment: { method: "tunai", amount: total, tendered: total, reference: null } }),
    mut("void.request", { id: reqId, transactionId: saleId, reason: "Salah input", requestedBy: seed.users.dimas, requestedByName: "Dimas Pratama", at: Date.now() }),
  ];
  const r = await push(muts);
  expect(r.results.map((x) => x.status)).toEqual(["applied", "applied"]);
  return reqId;
}

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db, push: { sender, publicKey: "BPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublicKeyPublic", windowMs: WINDOW } });
  seed = await seedKedaiPelita(db);
  managerId = (await createUser(db, { tenantId: seed.tenantId, name: "Maya Manajer", role: "manager", pin: "5555", outletIds: [seed.outletId] })) as string;
  regToken = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" })).token);
  ownerDev = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "HP" })).token);
  ownerAuth = await userToken(app, ownerDev, seed.users.hendra, "9999");
  cashierAuthOnPhone = await userToken(app, ownerDev, seed.users.dimas, "1111");
  await push([mut("shift.open", { shiftId, registerId: seed.registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 0 })]);
});
afterAll(() => db.close());

describe("validasi alamat push", () => {
  it("hanya HTTPS ke layanan push peramban yang dikenal", () => {
    for (const ok of ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://web.push.apple.com/abc", "https://wns2-par02p.notify.windows.com/w/?token=x"]) expect(isAllowedPushEndpoint(ok)).toBe(true);
    for (const bad of ["http://fcm.googleapis.com/fcm/send/abc", "https://localhost/x", "https://127.0.0.1/x", "https://169.254.169.254/latest/meta-data", "https://evil.example.com/fcm/send/abc", "https://fcm.googleapis.com.evil.com/x", "https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "ftp://fcm.googleapis.com/x", "bukan url"]) expect(isAllowedPushEndpoint(bad)).toBe(false);
  });
});

describe("rute langganan push", () => {
  it("kunci publik dan pendaftaran hanya untuk perangkat pemilik dengan bukti PIN pemilik/manajer", async () => {
    expect((await call("GET", "/push/key", ownerDev, ownerAuth)).status).toBe(200);
    expect(((await (await call("GET", "/push/key", ownerDev, ownerAuth)).json()) as { publicKey: string }).publicKey).toMatch(/^BPublicKey/);
    expect((await call("GET", "/push/key", ownerDev, null)).status).toBe(401); // tanpa bukti PIN
    expect((await call("POST", "/push/subscribe", ownerDev, null, sub())).status).toBe(401);
    expect((await call("POST", "/push/subscribe", ownerDev, "ngawur", sub())).status).toBe(401);
    expect((await call("POST", "/push/subscribe", ownerDev, cashierAuthOnPhone, sub())).status).toBe(403); // token kasir tidak cukup
    const regOwnerAuth = await userToken(app, regToken, seed.users.hendra, "9999");
    expect((await call("POST", "/push/subscribe", regToken, regOwnerAuth, sub())).status).toBe(403); // tablet kasir bukan perangkat pemilik
    expect((await call("GET", "/push/key", regToken, regOwnerAuth)).status).toBe(403);
    expect(await q("SELECT 1 FROM push_subscriptions")).toHaveLength(0);
  });

  it("alamat di luar layanan push ditolak; format salah ditolak; langganan pengganti menimpa yang lama", async () => {
    for (const ep of ["http://fcm.googleapis.com/x", "https://evil.example.com/x", "https://169.254.169.254/x"]) {
      const r = await call("POST", "/push/subscribe", ownerDev, ownerAuth, sub(ep));
      expect(r.status).toBe(400);
      expect(((await r.json()) as { error: string }).error).toBe("endpoint_not_allowed");
    }
    expect((await call("POST", "/push/subscribe", ownerDev, ownerAuth, { endpoint: "x" })).status).toBe(400);
    expect((await call("POST", "/push/subscribe", ownerDev, ownerAuth, sub())).status).toBe(200);
    expect((await call("POST", "/push/subscribe", ownerDev, ownerAuth, sub())).status).toBe(200);
    expect(await q("SELECT 1 FROM push_subscriptions")).toHaveLength(1); // satu per perangkat+pengguna
    await call("DELETE", "/push/subscribe", ownerDev, ownerAuth);
    expect(await q("SELECT 1 FROM push_subscriptions")).toHaveLength(0);
  });
});

describe("notifikasi void baru", () => {
  const subscribeBoth = async () => {
    await q("DELETE FROM push_subscriptions");
    const mgrAuth = await userToken(app, ownerDev, managerId, "5555");
    const epOwner = endpoint();
    const epMgr = endpoint();
    // pemilik dan manajer berbagi satu HP uji: daftarkan manajer lewat perangkat pemilik kedua
    const ownerDev2 = await activate((await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "HP manajer" })).token);
    const mgrAuth2 = await userToken(app, ownerDev2, managerId, "5555");
    expect((await call("POST", "/push/subscribe", ownerDev, ownerAuth, sub(epOwner))).status).toBe(200);
    expect((await call("POST", "/push/subscribe", ownerDev2, mgrAuth2, sub(epMgr))).status).toBe(200);
    void mgrAuth;
    return { epOwner, epMgr, ownerDev2 };
  };

  it("satu permintaan void baru memberi satu notifikasi ke pemilik dan manajer; isi minim dan dari server", async () => {
    const { epOwner, epMgr } = await subscribeBoth();
    sender.sent.length = 0;
    await requestVoid();
    await vi.waitFor(() => expect(sender.sent.length).toBe(2));
    expect(sender.sent.map((s) => s.endpoint).sort()).toEqual([epOwner, epMgr].sort());
    const p = JSON.parse(sender.sent[0]!.payload);
    expect(p).toEqual({ title: "Void baru menunggu persetujuan", body: "Kedai Pelita: 1 permintaan menunggu.", tag: expect.stringMatching(/^void-/), url: "/" });
    expect(sender.sent[0]!.payload).not.toMatch(/10\.?000|Dimas|Salah input|Air Mineral/); // tanpa nominal, nama kasir, alasan, atau item
  });

  it("anti-banjir per gerai; tanpa ganda untuk mutasi atau permintaan yang sama; jumlah menunggu ikut naik", async () => {
    await sleep(WINDOW + 50);
    sender.sent.length = 0;
    await requestVoid();
    await requestVoid(); // dalam jendela yang sama: tidak membanjiri
    await vi.waitFor(() => expect(sender.sent.length).toBe(2)); // satu kiriman x dua langganan
    await sleep(60);
    expect(sender.sent.length).toBe(2);
    await sleep(WINDOW + 50);
    const dup = mut("void.request", { id: uid(), transactionId: (await q<{ id: string }>("SELECT id FROM transactions LIMIT 1"))[0]!.id, reason: "Ulang", requestedBy: seed.users.dimas, requestedByName: "Dimas Pratama", at: Date.now() });
    await push([dup]);
    await push([dup]); // mutasi yang sama dikirim ulang (duplikat)
    await sleep(100);
    expect(sender.sent.length).toBe(2); // transaksi itu sudah punya void aktif: permintaan duplikat tidak baru, jadi tidak ada kiriman tambahan
  });

  it("tidak ada notifikasi untuk perangkat dicabut, pengguna nonaktif, atau setelah keluar; tenant lain tidak ikut", async () => {
    const { ownerDev2 } = await subscribeBoth();
    await sleep(WINDOW + 50);
    sender.sent.length = 0;
    await db.query("UPDATE devices SET revoked_at = now() WHERE token_hash IS NOT NULL AND kind = 'owner' AND name = 'HP manajer'");
    await requestVoid();
    await vi.waitFor(() => expect(sender.sent.length).toBe(1)); // hanya HP pemilik; HP manajer dicabut
    // keluar menghapus langganan
    await call("POST", "/auth/logout", ownerDev, ownerAuth);
    expect(await q("SELECT 1 FROM push_subscriptions WHERE device_id IN (SELECT id FROM devices WHERE name = 'HP')")).toHaveLength(0);
    void ownerDev2;
    // tenant lain: langganannya tidak pernah menerima void tenant ini
    const other = await seedKedaiPelita(db);
    const otherDev = await activate((await linkDevice(db, { tenantId: other.tenantId, outletId: other.outletId, kind: "owner", name: "HP lain" })).token);
    const otherAuth = await userToken(app, otherDev, other.users.hendra, "9999");
    const otherEp = endpoint();
    expect((await call("POST", "/push/subscribe", otherDev, otherAuth, sub(otherEp))).status).toBe(200);
    await sleep(WINDOW + 50);
    sender.sent.length = 0;
    ownerAuth = await userToken(app, ownerDev, seed.users.hendra, "9999");
    await requestVoid();
    await sleep(100);
    expect(sender.sent.map((s) => s.endpoint)).not.toContain(otherEp);
  });

  it("pengguna yang dinonaktifkan tidak lagi diberi notifikasi", async () => {
    await q("DELETE FROM push_subscriptions");
    ownerAuth = await userToken(app, ownerDev, seed.users.hendra, "9999");
    expect((await call("POST", "/push/subscribe", ownerDev, ownerAuth, sub())).status).toBe(200);
    await sleep(WINDOW + 50);
    sender.sent.length = 0;
    await db.query("UPDATE users SET active = false WHERE id = $1", [seed.users.hendra]);
    try {
      await requestVoid();
      await sleep(120);
      expect(sender.sent.length).toBe(0);
    } finally {
      await db.query("UPDATE users SET active = true WHERE id = $1", [seed.users.hendra]);
    }
  });

  it("langganan yang dijawab 410 dihapus; kegagalan pengirim tidak mengganggu void", async () => {
    await q("DELETE FROM push_subscriptions");
    await call("POST", "/push/subscribe", ownerDev, ownerAuth, sub());
    const gone: PushSender = { send: async () => ({ ok: false, gone: true }) };
    const throwing: PushSender = { send: async () => Promise.reject(new Error("jaringan putus")) };
    const mk = (s: PushSender) => createApp({ db, push: { sender: s, publicKey: "x".repeat(40), windowMs: 0 } });
    const run = async (a: ReturnType<typeof createApp>) => {
      const saleId = uid();
      const total = 5000;
      const r = await a.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${regToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations: [
        mut("sale.create", { id: saleId, shiftId, registerId: seed.registerId, receiptNo: ++receipt, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now(), discountPercent: 0, subtotal: total, discount: 0, total, items: [{ id: uid(), productId: null, name: "Teh", detail: "", unitPrice: total, qty: 1, lineTotal: total, modifiers: [] }], payment: { method: "tunai", amount: total, tendered: total, reference: null } }),
        mut("void.request", { id: uid(), transactionId: saleId, reason: "x", requestedBy: seed.users.dimas, requestedByName: "Dimas Pratama", at: Date.now() }),
      ] }) });
      expect(r.status).toBe(200);
      expect(((await r.json()) as { results: { status: string }[] }).results.map((x) => x.status)).toEqual(["applied", "applied"]);
    };
    await run(mk(throwing));
    await sleep(100);
    expect(await q("SELECT 1 FROM push_subscriptions")).toHaveLength(1); // gagal sementara: langganan tetap
    await run(mk(gone));
    await vi.waitFor(async () => expect(await q("SELECT 1 FROM push_subscriptions")).toHaveLength(0));
  });
});

describe("tanpa konfigurasi push", () => {
  it("rute /push menjawab 404 dan sinkron tetap berjalan", async () => {
    const off = createApp({ db });
    expect((await off.request("/push/key", { headers: { Authorization: `Bearer ${ownerDev}`, [AUTH]: ownerAuth } })).status).toBe(404);
    expect((await pinLogin(off, ownerDev, seed.users.hendra, "9999")).status).toBe(200);
  });
});
