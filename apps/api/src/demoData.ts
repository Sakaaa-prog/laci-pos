/**
 * Riwayat demo untuk "Kedai Pelita": 7 hari penjualan (semua metode bayar), shift tertutup dengan selisih kecil, kas keluar, dan beberapa void.
 * Dikirim lewat rute API yang sama dengan klien sungguhan (push dan void/decide), jadi data demo ikut aturan server.
 * Hanya untuk server pengembangan/demo (dev-mem); deterministik (PRNG berbenih) supaya demo selalu sama.
 */
import { cartTotals, cashDiff, type AuditAction } from "@laci/shared";
import type { createApp } from "./app";
import type { SqlRunner } from "./db/sql";
import { linkDevice } from "./provisioning";
import type { seedKedaiPelita } from "./provisioning";

type App = ReturnType<typeof createApp>;
type Seeded = Awaited<ReturnType<typeof seedKedaiPelita>>;

const WITA = 8 * 3600_000;
const HOUR = 3600_000;

function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MENU: [string, number, number][] = [
  ["Kopi Susu", 22000, 5], ["Americano", 18000, 3], ["Latte", 26000, 3], ["Cappuccino", 26000, 2], ["Matcha Latte", 28000, 2], ["Teh Tarik", 15000, 2],
  ["Es Teh Manis", 8000, 3], ["Air Mineral", 5000, 2], ["Croissant", 20000, 2], ["Roti Bakar Cokelat", 17000, 2], ["Nasi Goreng", 28000, 2], ["Mie Goreng", 25000, 1],
  ["Pisang Goreng", 12000, 2], ["Kentang Goreng", 15000, 1],
];
const SENDERS = ["Bu Maya", "Pak Anto", "Sari", "Rudi", "Dewi"];

export interface DemoOptions {
  days?: number;
  now?: number;
}

export async function seedDemoHistory(db: SqlRunner, app: App, seed: Seeded, opts: DemoOptions = {}) {
  const days = opts.days ?? 7;
  const now = opts.now ?? Date.now();
  const rnd = prng(20261214);
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)]!;

  const link = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "register", registerId: seed.registerId, name: "Tablet kasir (demo)" });
  const act = await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: link.token }) });
  const device = ((await act.json()) as { deviceToken: string }).deviceToken;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    app.request(path, { method: "POST", headers: { Authorization: `Bearer ${device}`, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

  const names: Record<string, { id: string; name: string }> = { dimas: { id: seed.users.dimas, name: "Dimas Pratama" }, rina: { id: seed.users.rina, name: "Rina Lestari" } };
  const weights = MENU.flatMap(([n, , w]) => Array<string>(w).fill(n));
  const price = new Map(MENU.map(([n, p]) => [n, p]));

  let seq = 0;
  let receiptNo = 0;
  const batch: unknown[] = [];
  const env = (type: string, payload: unknown) => batch.push({ id: crypto.randomUUID(), seq: seq++, type, clientTs: Date.now(), schemaVersion: 1, payload });
  const audit = (who: { id: string; name: string }, action: AuditAction, meta: Record<string, string | number>, at: number) =>
    env("audit.log", { id: crypto.randomUUID(), actorId: who.id, actorName: who.name, action, meta, at: Math.floor(at) });
  const flush = async () => {
    for (let i = 0; i < batch.length; i += 90) {
      const res = await post("/sync/push", { mutations: batch.slice(i, i + 90) });
      const body = (await res.json()) as { results: { status: string; reason?: string }[] };
      const bad = body.results.find((r) => r.status === "rejected");
      if (bad) throw new Error(`Data demo ditolak: ${bad.reason}`);
    }
    batch.length = 0;
  };

  const sales: { id: string; no: number; cashier: string; total: number }[] = [];
  const today = Math.floor((now + WITA) / (24 * HOUR)) * 24 * HOUR - WITA; // 00:00 WITA hari ini (dalam UTC ms)

  for (let d = days - 1; d >= 0; d--) {
    const dayStart = today - d * 24 * HOUR;
    const weekend = new Date(dayStart + WITA).getUTCDay() % 6 === 0;
    for (const [who, from, to] of [["dimas", 7, 15], ["rina", 15, 23]] as const) {
      const openedAt = dayStart + from * HOUR + Math.floor(rnd() * 10) * 60_000;
      const limit = Math.min(dayStart + to * HOUR, now - 5 * 60_000);
      if (limit <= openedAt + 30 * 60_000) continue;
      const cashier = names[who]!;
      const shiftId = crypto.randomUUID();
      const openingCash = 200_000;
      audit(cashier, "login", {}, openedAt - 60_000);
      audit(cashier, "shift_open", { modal: openingCash }, openedAt);
      env("shift.open", { shiftId, registerId: seed.registerId, cashierId: cashier.id, cashierName: cashier.name, label: who === "dimas" ? "Pagi 07:00–15:00" : "Siang 15:00–23:00", openedAt, openingCash });
      const count = Math.round((weekend ? 22 : 14) * (0.7 + rnd() * 0.6));
      let cash = openingCash;
      const times = Array.from({ length: count }, () => openedAt + 10 * 60_000 + rnd() * (limit - openedAt - 20 * 60_000)).sort((a, b) => a - b);
      for (const at of times) {
        const lines = 1 + Math.floor(rnd() * 3);
        const items = Array.from({ length: lines }, () => {
          const name = pick(weights);
          const qty = 1 + (rnd() < 0.25 ? 1 : 0);
          const unitPrice = price.get(name)!;
          return { id: crypto.randomUUID(), productId: seed.products[name] ?? null, name, detail: "", unitPrice, qty, lineTotal: unitPrice * qty, modifiers: [] };
        });
        const discountPercent = rnd() < 0.08 ? 10 : 0;
        const t = cartTotals(items.map((i) => ({ unitPrice: i.unitPrice, qty: i.qty })), discountPercent);
        const r = rnd();
        const method = r < 0.5 ? "tunai" : r < 0.8 ? "qris" : r < 0.9 ? "debit" : "transfer";
        const tendered = method === "tunai" ? Math.ceil(t.total / 10000) * 10000 + (rnd() < 0.3 ? 50000 : 0) : null;
        const reference = method === "debit" ? `EDC-${String(1000 + Math.floor(rnd() * 9000))}` : method === "transfer" ? `Transfer ${pick(SENDERS)}` : null;
        const id = crypto.randomUUID();
        receiptNo++;
        if (method === "tunai") cash += t.total;
        env("sale.create", {
          id, shiftId, registerId: seed.registerId, receiptNo, cashierId: cashier.id, cashierName: cashier.name, createdAt: Math.floor(at), discountPercent, subtotal: t.subtotal, discount: t.discount, total: t.total, items,
          payment: { method, amount: t.total, tendered, reference, confirmedBy: method === "qris" ? cashier : null },
        });
        sales.push({ id, no: receiptNo, cashier: who, total: t.total });
      }
      if (rnd() < 0.5) {
        env("cash.movement", { id: crypto.randomUUID(), shiftId, registerId: seed.registerId, direction: "out", amount: 25000, note: "Beli es batu", at: Math.floor(openedAt + (limit - openedAt) / 2) });
        cash -= 25000;
        audit(cashier, "cash_out", { amount: 25000, note: "Beli es batu" }, openedAt + (limit - openedAt) / 2);
      }
      const diff = rnd() < 0.6 ? 0 : pick([-5000, -2000, 3000, 10000]);
      audit(cashier, "shift_close", { counted: cash + diff, expected: cash, diffText: cashDiff(cash + diff, cash).text }, limit);
      env("shift.close", { shiftId, registerId: seed.registerId, closedAt: Math.floor(limit), countedCash: cash + diff, expectedCash: cash });
    }
  }
  await flush();

  // Void: dua disetujui, satu ditolak, dua menunggu persetujuan di HP pemilik.
  const candidates = sales.filter((s) => s.no % 7 === 0).slice(-5);
  const reasons = ["Salah input", "Pelanggan membatalkan", "Retur barang", "Salah input", "Pelanggan membatalkan"];
  const requests = candidates.map((s, i) => ({ s, id: crypto.randomUUID(), reason: reasons[i]! }));
  for (const q of requests) audit(names[q.s.cashier]!, "void_request", { receipt: `#${q.s.no}`, reason: q.reason }, now - 3_600_000);
  for (const q of requests) env("void.request", { id: q.id, transactionId: q.s.id, reason: q.reason, requestedBy: names[q.s.cashier]!.id, requestedByName: names[q.s.cashier]!.name, at: now - 3_600_000 });
  await flush();
  const pin = await app.request("/auth/pin", { method: "POST", headers: { Authorization: `Bearer ${device}`, "Content-Type": "application/json" }, body: JSON.stringify({ userId: seed.users.hendra, pin: "9999" }) });
  const proof = ((await pin.json()) as { token: string }).token;
  for (const [i, q] of requests.slice(0, 3).entries()) {
    const res = await post("/void/decide", { requestId: q.id, decision: i === 2 ? "reject" : "approve", auditId: crypto.randomUUID(), receipt: `#${q.s.no}` }, { "X-Laci-Auth": proof });
    if (!res.ok) throw new Error(`Keputusan void demo gagal: ${res.status}`);
  }
  return { sales: sales.length, voids: requests.length };
}
