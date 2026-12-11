import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATION_SCHEMA_VERSION, type MutationEnvelope } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

/** Pengujian kekacauan (ARCHITECTURE 5.6): N penjualan acak, jaringan putus, paket ganda, jawaban hilang, proses mati. */
let db: Awaited<ReturnType<typeof createTestDb>>;
let app: ReturnType<typeof createApp>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;
let token: string;

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  app = createApp({ db });
  seed = await seedKedaiPelita(db);
  const link = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet" });
  const res = await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: link.token }) });
  token = ((await res.json()) as { deviceToken: string }).deviceToken;
});
afterAll(() => db.close());

/** Pembangkit acak berbiji agar kegagalan dapat diulang. */
function rng(seedNo: number) {
  let s = seedNo >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

async function rawPush(mutations: MutationEnvelope[]) {
  const res = await app.request("/sync/push", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mutations }) });
  return ((await res.json()) as { results: { id: string; status: string }[] }).results;
}

describe("uji kekacauan", () => {
  for (const seedNo of [1, 7, 42]) {
    it(`benih ${seedNo}: tepat N transaksi, tanpa duplikat dan tanpa kehilangan`, async () => {
      const rand = rng(seedNo);
      const N = 40;
      const shiftId = crypto.randomUUID();
      const queue: MutationEnvelope[] = [];
      let seq = 0;
      const add = (type: string, payload: unknown) => queue.push({ id: crypto.randomUUID(), seq: seq++, type, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION, payload });
      add("shift.open", { shiftId, registerId: seed.registerId, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", label: "Pagi", openedAt: Date.now(), openingCash: 200000 });
      const saleIds: string[] = [];
      for (let i = 0; i < N; i++) {
        const qty = 1 + Math.floor(rand() * 3);
        const total = 8000 * qty;
        const id = crypto.randomUUID();
        saleIds.push(id);
        add("sale.create", {
          id, shiftId, registerId: seed.registerId, receiptNo: 5000 + i, cashierId: seed.users.dimas, cashierName: "Dimas Pratama", createdAt: Date.now(),
          discountPercent: 0, subtotal: total, discount: 0, total,
          items: [{ id: crypto.randomUUID(), productId: seed.products["Es Teh Manis"]!, name: "Es Teh Manis", detail: "", unitPrice: 8000, cost: 2000, qty, lineTotal: total, modifiers: [] }],
          payment: { method: "tunai", amount: total, tendered: total, reference: null },
        });
        if (rand() < 0.3) add("audit.log", { id: crypto.randomUUID(), actorId: seed.users.dimas, actorName: "Dimas Pratama", action: "login", meta: {}, at: Date.now() });
      }

      // Klien tiruan: antrean berurutan, kumpulan acak, jaringan putus acak, jawaban hilang (server sudah menerapkan),
      // paket dikirim dua kali, dan "proses mati" (hanya hasil yang sempat tercatat yang menghapus antrean).
      let guard = 0;
      while (queue.length && guard++ < 2000) {
        const batch = queue.slice(0, 1 + Math.floor(rand() * 8));
        const roll = rand();
        if (roll < 0.2) continue; // jaringan putus sebelum sampai
        const results = await rawPush(batch);
        if (roll < 0.35) await rawPush(batch); // paket ganda
        if (roll < 0.5) continue; // jawaban hilang: klien tidak tahu, kirim ulang nanti
        for (const r of results) {
          expect(["applied", "duplicate"]).toContain(r.status);
          const at = queue.findIndex((m) => m.id === r.id);
          if (at >= 0) queue.splice(at, 1);
        }
      }
      expect(queue).toHaveLength(0);

      const rows = await withTenant(db, seed.tenantId, async (tx) => (await tx.query<{ id: string }>("SELECT id FROM transactions WHERE shift_id = $1", [shiftId])).rows);
      expect(rows).toHaveLength(N);
      expect(new Set(rows.map((r) => r.id))).toEqual(new Set(saleIds));
      const pay = await withTenant(db, seed.tenantId, async (tx) => (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM payments p JOIN transactions t ON t.id = p.transaction_id WHERE t.shift_id = $1", [shiftId])).rows[0]);
      expect(pay?.n).toBe(N);
    });
  }
});
