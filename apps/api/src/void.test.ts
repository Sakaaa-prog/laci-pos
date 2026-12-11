import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let token: string;
let ownerAuth: string;
let cashierAuth: string;
let seq = 0;
const uid = () => crypto.randomUUID();

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db });
  seed = await seedKedaiPelita(db);
  const link = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" });
  const res = await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: link.token }) });
  token = ((await res.json()) as { deviceToken: string }).deviceToken;
  ownerAuth = await userToken(app, token, seed.users.hendra, "9999");
  cashierAuth = await userToken(app, token, seed.users.dimas, "1111");
});
afterAll(() => db.close());

const mut = (type: string, payload: unknown): MutationEnvelope => ({ id: uid(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
const push = async (mutations: MutationEnvelope[]) => {
  const res = await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
  return ((await res.json()) as { results: { status: string; reason?: string }[] }).results;
};
const q = <T>(sql: string, p: unknown[] = []) => withTenant(db, seed.tenantId, async (tx) => (await tx.query<T>(sql, p)).rows);

const shiftId = uid();
const sale = (receiptNo: number) => ({
  id: uid(), shiftId, registerId: seed.registerId, receiptNo, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now(),
  discountPercent: 0, subtotal: 10000, discount: 0, total: 10000,
  items: [{ id: uid(), productId: null, name: "Air Mineral", detail: "", unitPrice: 10000, qty: 1, lineTotal: 10000, modifiers: [] }],
  payment: { method: "tunai", amount: 10000, tendered: 10000, reference: null },
});
const request = (transactionId: string, reason = "Salah input") => ({ id: uid(), transactionId, reason, requestedBy: seed.users.dimas, requestedByName: "Dimas Pratama", at: Date.now() });
const decide = async (requestId: string, decision: "approve" | "reject", auth: string | null = ownerAuth) => {
  const res = await app.request("/void/decide", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(auth ? { [AUTH]: auth } : {}) }, body: JSON.stringify({ requestId, decision, auditId: uid(), receipt: "#2001" }) });
  return { status: res.status, body: (await res.json()) as { status?: string; applied?: boolean; error?: string } };
};
const statusOf = async (id: string) => (await q<{ status: string }>("SELECT status FROM transactions WHERE id = $1", [id]))[0]!.status;

describe("void", () => {
  it("permintaan tidak mengubah transaksi; persetujuan mengubah status menjadi void; transaksi tidak dihapus", async () => {
    const s = sale(2001);
    await push([mut("shift.open", { shiftId, registerId: seed.registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 0 }), mut("sale.create", s)]);
    const r = request(s.id);
    expect((await push([mut("void.request", r)]))[0]!.status).toBe("applied");
    expect(await statusOf(s.id)).toBe("completed");
    expect((await decide(r.id, "approve")).body).toMatchObject({ status: "approved", applied: true });
    expect(await statusOf(s.id)).toBe("void");
    expect(await q("SELECT action, actor_name FROM audit_log WHERE action = 'void_approve'")).toEqual([{ action: "void_approve", actor_name: "Hendra Wijaya" }]);
    expect(await q("SELECT 1 FROM transactions WHERE id = $1", [s.id])).toHaveLength(1);
  });

  it("void ganda tidak berefek dan keputusan ganda tidak mengubah hasil", async () => {
    const s = sale(2002);
    await push([mut("sale.create", s)]);
    const r1 = request(s.id);
    await push([mut("void.request", r1), mut("void.request", request(s.id, "Retur barang"))]);
    expect(await q("SELECT 1 FROM void_requests WHERE transaction_id = $1", [s.id])).toHaveLength(1);
    expect((await decide(r1.id, "approve")).body.applied).toBe(true);
    expect((await decide(r1.id, "reject")).body).toMatchObject({ status: "approved", applied: false });
    expect(await statusOf(s.id)).toBe("void");
    expect((await q<{ status: string }>("SELECT status FROM void_requests WHERE id = $1", [r1.id]))[0]!.status).toBe("approved");
  });

  it("ditolak: transaksi tetap aktif dan boleh diajukan lagi", async () => {
    const s = sale(2003);
    await push([mut("sale.create", s)]);
    const r1 = request(s.id);
    await push([mut("void.request", r1)]);
    expect((await decide(r1.id, "reject")).body.status).toBe("rejected");
    expect(await statusOf(s.id)).toBe("completed");
    const r2 = request(s.id, "Pelanggan membatalkan");
    expect((await push([mut("void.request", r2)]))[0]!.status).toBe("applied");
    expect(await q("SELECT 1 FROM void_requests WHERE transaction_id = $1", [s.id])).toHaveLength(2);
  });

  it("kasir tidak boleh memutuskan; transaksi atau permintaan tidak ada ditolak", async () => {
    const s = sale(2004);
    await push([mut("sale.create", s)]);
    const r = request(s.id);
    await push([mut("void.request", r)]);
    expect((await decide(r.id, "approve", cashierAuth)).status).toBe(403); // token kasir tidak berlaku untuk keputusan pemilik
    expect((await decide(r.id, "approve", null)).status).toBe(401); // tanpa bukti PIN
    expect((await decide(r.id, "approve", "token-ngawur")).status).toBe(401);
    expect((await push([mut("void.decide", { requestId: r.id, decision: "approve", decidedBy: seed.users.hendra, decidedByName: "Hendra Wijaya", at: Date.now() })]))[0]).toMatchObject({ status: "rejected", reason: "owner_proof_required" }); // ID pemilik saja tidak cukup
    expect(await statusOf(s.id)).toBe("completed");
    expect((await q<{ status: string }>("SELECT status FROM void_requests WHERE id = $1", [r.id]))[0]!.status).toBe("pending");
    expect((await push([mut("void.request", request(uid()))]))[0]).toMatchObject({ status: "rejected", reason: "transaction_not_found" });
    expect((await decide(uid(), "approve")).status).toBe(404);
  });

  it("permintaan void tidak dapat dihapus atau diubah selain keputusannya; transaksi void tidak bisa dikembalikan", async () => {
    const [r] = await q<{ id: string; transaction_id: string }>("SELECT id, transaction_id FROM void_requests LIMIT 1");
    await expect(q("DELETE FROM void_requests WHERE id = $1", [r!.id])).rejects.toThrow();
    await expect(q("UPDATE void_requests SET reason = 'x' WHERE status = 'pending'")).rejects.toThrow();
    const [v] = await q<{ id: string }>("SELECT id FROM transactions WHERE status = 'void' LIMIT 1");
    await expect(q("UPDATE transactions SET status = 'completed' WHERE id = $1", [v!.id])).rejects.toThrow();
  });
});
