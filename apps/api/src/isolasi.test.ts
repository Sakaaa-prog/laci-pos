import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { AUTH, userToken } from "./test-auth";
import { createTestDb } from "./test-db";

/** Isolasi tenant (tugas D): pemilik dan perangkat tenant B mencoba membaca dan mengubah data tenant A lewat setiap rute utama. */
let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let A: Awaited<ReturnType<typeof seedKedaiPelita>>;
let B: Awaited<ReturnType<typeof seedKedaiPelita>>;
let bReg = "";
let bOwner = "";
let bProof = "";
let saleId = "";
let voidId = "";
const uid = () => crypto.randomUUID();
let seq = 0;
const activate = async (t: string) => ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: t }) })).json()) as { deviceToken: string }).deviceToken;
const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
const call = (method: string, path: string, token: string, proof?: string, body?: unknown) =>
  app.request(path, { method, headers: { Authorization: `Bearer ${token}`, ...(proof ? { [AUTH]: proof } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const A_IDS = () => [A.tenantId, A.outletId, A.registerId, saleId, voidId, ...Object.values(A.users), ...Object.values(A.products)];
const noLeak = (text: string) => {
  for (const id of A_IDS()) expect(text, `kebocoran id tenant A: ${id}`).not.toContain(id);
};

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db, limits: { devicePerMin: 1_000_000, pinPerMin: 1_000_000, ownerWritePerMin: 1_000_000 } });
  A = await seedKedaiPelita(db);
  B = await seedKedaiPelita(db);
  const aReg = await activate((await linkDevice(db, { tenantId: A.tenantId, outletId: A.outletId, kind: "register", registerId: A.registerId, name: "A" })).token);
  bReg = await activate((await linkDevice(db, { tenantId: B.tenantId, outletId: B.outletId, kind: "register", registerId: B.registerId, name: "B" })).token);
  bOwner = await activate((await linkDevice(db, { tenantId: B.tenantId, outletId: B.outletId, kind: "owner", name: "HP B" })).token);
  bProof = await userToken(app, bOwner, B.users.hendra, "9999");
  // Data tenant A: satu penjualan dan satu permintaan void.
  const shiftId = uid();
  saleId = uid();
  const push = (ms: MutationEnvelope[]) => call("POST", "/sync/push", aReg, undefined, { mutations: ms });
  await push([
    mut("shift.open", { shiftId, registerId: A.registerId, cashierId: A.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 0 }),
    mut("sale.create", { id: saleId, shiftId, registerId: A.registerId, receiptNo: 1, cashierId: A.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now(), discountPercent: 0, subtotal: 10000, discount: 0, total: 10000, items: [{ id: uid(), productId: null, name: "Kopi", detail: "", unitPrice: 10000, qty: 1, lineTotal: 10000, modifiers: [] }], payment: { method: "tunai", amount: 10000, tendered: 10000, reference: null } }),
  ]);
  voidId = uid();
  await push([mut("void.request", { id: voidId, transactionId: saleId, reason: "Salah input", requestedBy: A.users.dimas, requestedByName: "Dimas Pratama", at: Date.now() })]);
}, 120_000);
afterAll(() => db.close());

describe("tenant B tidak dapat membaca data tenant A", () => {
  it.each([
    ["GET", "/sync/snapshot"],
    ["GET", "/sync/pull?since=0"],
    ["GET", "/reports/owner"],
    ["GET", "/reports/monthly"],
    ["GET", "/menu"],
    ["GET", "/settings"],
    ["GET", "/recovery"],
  ])("%s %s dari perangkat dan pemilik B tidak memuat id tenant A", async (method, path) => {
    const token = path.startsWith("/sync/pull") ? bReg : bOwner;
    const res = await call(method, path, token, path.startsWith("/sync") ? undefined : bProof);
    expect(res.status).toBeLessThan(500);
    noLeak(await res.text());
  });

  it("perangkat pemilik B menarik data: tidak ada transaksi A", async () => {
    const res = await call("GET", "/sync/pull?since=0", bOwner);
    expect(res.status).toBe(200);
    const body = await res.text();
    noLeak(body);
    expect(JSON.parse(body).transactions).toHaveLength(0);
  });

  it("laporan pemilik B tidak menghitung penjualan A", async () => {
    const rep = (await (await call("GET", "/reports/owner", bOwner, bProof)).json()) as { outlets: { today: { trx: number; omzet: number } }[]; voids: unknown[] };
    expect(rep.outlets.every((o) => o.today.trx === 0 && o.today.omzet === 0)).toBe(true);
    expect(rep.voids).toHaveLength(0);
  });
});

describe("tenant B tidak dapat mengubah data tenant A", () => {
  const aState = () =>
    withTenant(db, A.tenantId, async (tx) => ({
      userName: (await tx.query<{ name: string; active: boolean }>("SELECT name, active FROM users WHERE id = $1", [A.users.dimas])).rows[0],
      products: (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM products")).rows[0]!.n,
      void: (await tx.query<{ status: string }>("SELECT status FROM void_requests WHERE id = $1", [voidId])).rows[0],
      tx: (await tx.query<{ status: string; total: string }>("SELECT status, total FROM transactions WHERE id = $1", [saleId])).rows[0],
    }));

  it("ubah pengguna, buka kunci PIN, hapus menu, dan putuskan void milik A semuanya gagal (404/400) dan data A utuh", async () => {
    const before = await aState();
    const product = Object.values(A.products)[0]!;
    const results = [
      await call("PUT", `/users/${A.users.dimas}`, bOwner, bProof, { name: "Diretas", active: false, pin: "7391" }),
      await call("POST", `/users/${A.users.dimas}/unlock`, bOwner, bProof, {}),
      await call("DELETE", `/menu/${product}`, bOwner, bProof, { auditId: uid() }),
      await call("POST", "/void/decide", bOwner, bProof, { requestId: voidId, decision: "approve", auditId: uid(), receipt: "#1" }),
    ];
    for (const r of results) {
      expect([400, 404], `${r.url}: status ${r.status}`).toContain(r.status);
      noLeak(await r.text());
    }
    expect(await aState()).toEqual(before);
    expect(before.void?.status).toBe("pending");
  });

  it("sinkron: permintaan void B atas transaksi A ditolak (transaction_not_found), dan transaksi A tetap aktif", async () => {
    const res = (await (await call("POST", "/sync/push", bReg, undefined, { mutations: [mut("void.request", { id: uid(), transactionId: saleId, reason: "Coba", requestedBy: B.users.dimas, requestedByName: "Dimas", at: Date.now() })] })).json()) as { results: { status: string; reason?: string }[] };
    expect(res.results[0]).toMatchObject({ status: "rejected", reason: "transaction_not_found" });
    expect((await aState()).tx?.status).toBe("completed");
  });

  it("bukti PIN pemilik B tidak berlaku di perangkat tenant A", async () => {
    const aOwnerDevice = await activate((await linkDevice(db, { tenantId: A.tenantId, outletId: A.outletId, kind: "owner", name: "HP A" })).token);
    expect((await call("GET", "/reports/owner", aOwnerDevice, bProof)).status).toBe(401);
    expect((await call("POST", "/void/decide", aOwnerDevice, bProof, { requestId: voidId, decision: "approve", auditId: uid(), receipt: "#1" })).status).toBe(401);
    expect((await aState()).void?.status).toBe("pending");
  });
});

describe("media", () => {
  it("jalur media menolak nama di luar pola (penelusuran folder, ekstensi lain)", async () => {
    for (const p of ["/media/..%2F..%2Fetc/passwd", `/media/${A.tenantId}/x.svg`, `/media/${A.tenantId}/${uid()}.html`, `/media/${A.tenantId}/..%2F${uid()}.png`]) expect((await app.request(p)).status).toBe(404);
  });
});

describe("pembatas laju tidak bisa dihindari dengan X-Forwarded-For palsu", () => {
  it("aktivasi: entri pertama yang dipalsukan klien tidak mengganti ember; yang dihitung entri terakhir dari proxy", async () => {
    const limited = createApp({ db, limits: { activatePerMin: 2 } });
    const post = (xff: string) => limited.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": xff }, body: JSON.stringify({ token: "salah" }) });
    expect((await post("1.1.1.1, 10.0.0.9")).status).toBe(400);
    expect((await post("2.2.2.2, 10.0.0.9")).status).toBe(400);
    expect((await post("3.3.3.3, 10.0.0.9")).status).toBe(429); // klien yang sama (proxy menulis 10.0.0.9) tetap terbatasi
    expect((await post("3.3.3.3, 10.0.0.77")).status).toBe(400); // klien lain
  });
});
