import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MutationEnvelope, PushResult } from "@laci/shared";
import { LaciDB } from "../db/schema";
import type { Api } from "./api";
import { flush } from "./engine";

/** Ketahanan antrean klien (tugas 2): 2.000 mutasi tertunda, server mati lalu hidup, jawaban sebagian, pengiriman ulang. */
let db: LaciDB;
const N = 2000;

const fakeApi = (handler: (m: MutationEnvelope[]) => Promise<PushResult[]>): Api => ({ activate: vi.fn(), snapshot: vi.fn(), ownerReport: vi.fn(), monthlyReport: vi.fn(), pull: vi.fn(), menuList: vi.fn(), pinLogin: vi.fn(), authLogout: vi.fn(), voidDecide: vi.fn(), menuSave: vi.fn(), userCreate: vi.fn(), userUpdate: vi.fn(), userUnlock: vi.fn(), pushKey: vi.fn(), pushSubscribe: vi.fn(), pushUnsubscribe: vi.fn(), push: vi.fn(handler) } as unknown as Api);

/** Server tiruan idempoten: mencatat tiap id sekali; id yang sudah ada dijawab duplicate. */
function ledgerServer() {
  const ledger = new Map<string, number>();
  const calls: number[] = [];
  const apply = (ms: MutationEnvelope[]): PushResult[] =>
    ms.map((m) => {
      calls.push(1);
      if (ledger.has(m.id)) return { id: m.id, status: "duplicate" };
      ledger.set(m.id, m.seq);
      return { id: m.id, status: "applied" };
    });
  return { ledger, apply, calls };
}

beforeEach(async () => {
  db = new LaciDB(`ketahanan-${Math.random()}`);
  await db.outbox.bulkAdd(Array.from({ length: N }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, type: "sale.create", payload: { id: `t${i}` }, clientTs: Date.now(), schemaVersion: 1 })));
});

describe("antrean 2.000 mutasi", () => {
  it("server mati di tengah, lalu hidup: semua terkirim tepat sekali dan antrean kosong; urutan seq terjaga", async () => {
    const srv = ledgerServer();
    let n = 0;
    const flaky = fakeApi(async (ms) => {
      if (++n === 11) throw new TypeError("server mati"); // kumpulan ke-11 gagal
      return srv.apply(ms);
    });
    const r1 = await flush(db, flaky);
    expect(r1.failed).toBe(true);
    expect(await db.outbox.count()).toBe(N - 10 * 50);
    expect(srv.ledger.size).toBe(10 * 50);
    const r2 = await flush(db, flaky);
    expect(r2.failed).toBe(false);
    expect(await db.outbox.count()).toBe(0);
    expect(srv.ledger.size).toBe(N);
    const order = [...srv.ledger.values()];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  }, 120_000);

  it("jawaban hilang (server menerapkan tapi klien tidak menerima): kirim ulang dijawab duplicate, tanpa ganda dan tanpa kehilangan", async () => {
    const srv = ledgerServer();
    let n = 0;
    const lossy = fakeApi(async (ms) => {
      const res = srv.apply(ms);
      if (++n % 3 === 0) throw new TypeError("jawaban hilang");
      return res;
    });
    for (let i = 0; i < 100 && (await db.outbox.count()) > 0; i++) await flush(db, lossy);
    expect(await db.outbox.count()).toBe(0);
    expect(srv.ledger.size).toBe(N);
  }, 120_000);

  it("jawaban sebagian (id tidak dijawab tetap di antrean) dan penolakan tidak menahan sisanya", async () => {
    const srv = ledgerServer();
    const partial = fakeApi(async (ms) => {
      const res = srv.apply(ms);
      return res.filter((r, i) => !(r.status === "applied" && i % 5 === 0)); // jawaban 'applied' tiap kelima hilang; pengiriman ulang dijawab duplicate
    });
    for (let i = 0; i < 200 && (await db.outbox.count()) > 0; i++) await flush(db, partial);
    expect(await db.outbox.count()).toBe(0);
    expect(srv.ledger.size).toBe(N);

    await db.outbox.bulkAdd(Array.from({ length: 10 }, (_, i) => ({ id: `00000000-0000-4000-8000-ffff0000000${i}`, type: "sale.create", payload: { id: `r${i}` }, clientTs: Date.now(), schemaVersion: 1 })));
    const rej = fakeApi(async (ms) => ms.map((m, i) => (i % 2 ? { id: m.id, status: "rejected" as const, reason: "shift_not_found" } : { id: m.id, status: "applied" as const })));
    const out = await flush(db, rej);
    expect(out).toMatchObject({ sent: 5, rejected: 5, failed: false });
    expect(await db.outbox.count()).toBe(0);
    expect(await db.rejected.count()).toBe(5);
  }, 120_000);
});

describe("perangkat dicabut atau token ditolak", () => {
  it("401 dari server: antrean utuh (tidak ada yang dihapus), dilaporkan gagal, lalu terkirim penuh setelah masuk lagi", async () => {
    let revoked = true;
    const srv = ledgerServer();
    const api = fakeApi(async (ms) => {
      if (revoked) throw Object.assign(new Error("API 401: unauthorized"), { status: 401 });
      return srv.apply(ms);
    });
    const r1 = await flush(db, api);
    expect(r1).toMatchObject({ sent: 0, failed: true });
    expect(await db.outbox.count()).toBe(N);
    revoked = false;
    const r2 = await flush(db, api);
    expect(r2.failed).toBe(false);
    expect(srv.ledger.size).toBe(N);
    expect(await db.outbox.count()).toBe(0);
  });
});
