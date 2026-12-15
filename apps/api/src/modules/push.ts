import {
  auditPayloadSchema,
  businessDate,
  cartTotals,
  MUTATION_SCHEMA_VERSION,
  pushRequestSchema,
  salePayloadSchema,
  cashMovementPayloadSchema,
  shiftClosePayloadSchema,
  shiftOpenPayloadSchema,
  voidRequestPayloadSchema,
  shiftSummary,
  type PayMethod,
  type MutationEnvelope,
  type PushResult,
} from "@laci/shared";
import { randomUUID } from "node:crypto";
import { withTenant, type SqlRunner } from "../db/sql";
import type { DeviceContext } from "./devices";
import type { Notifier } from "./notify";

/** Mutasi ditolak karena tidak valid (bukan galat server). Dicatat sebagai rejected dan masuk antrean "perlu tindakan" klien. */
class Reject extends Error {}

/** Efek yang harus dijalankan setelah transaksi dikomit (mis. notifikasi); handler hanya melaporkannya. */
type AfterCommit = { voidRequested: string };
type Handler = (tx: SqlRunner, ctx: DeviceContext, m: MutationEnvelope) => Promise<void | AfterCommit>;

const ts = (ms: number) => new Date(ms);

function parse<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }, payload: unknown): T {
  const r = schema.safeParse(payload);
  if (!r.success) throw new Reject("payload_invalid");
  return r.data;
}

function requireRegister(ctx: DeviceContext, registerId: string) {
  if (ctx.kind !== "register" || ctx.registerId !== registerId) throw new Reject("register_mismatch");
}

/** Kasir yang tidak dikenal server (data lama atau salah) diganti pemilik agar kunci asing shift tidak membuat server galat dan menahan antrean. */
async function knownCashier(tx: SqlRunner, cashierId: string, cashierName: string): Promise<{ id: string; name: string; replaced: boolean }> {
  const known = await tx.query("SELECT 1 FROM users WHERE id = $1", [cashierId]);
  if (known.rows.length) return { id: cashierId, name: cashierName, replaced: false };
  const owner = (await tx.query<{ id: string; name: string }>("SELECT id, name FROM users WHERE role = 'owner' ORDER BY created_at LIMIT 1")).rows[0];
  return owner ? { ...owner, replaced: true } : { id: cashierId, name: cashierName, replaced: false };
}

/** Shift pengganti untuk penjualan atau kas yatim: sudah tertutup (tidak mengganggu shift aktif laci), bertanda bentrok agar pemilik meninjau. */
async function createPlaceholderShift(tx: SqlRunner, ctx: DeviceContext, p: { shiftId: string; registerId: string; cashierId: string; cashierName: string; createdAt: number }) {
  const c = await knownCashier(tx, p.cashierId, p.cashierName);
  await tx.query(
    `INSERT INTO shifts (id, tenant_id, outlet_id, register_id, cashier_id, cashier_name, label, opened_at, closed_at, opening_cash, conflict, device_id)
     VALUES ($1,$2,$3,$4,$5,$6,NULL,$7,$7,0,true,$8) ON CONFLICT (id) DO NOTHING`,
    [p.shiftId, ctx.tenantId, ctx.outletId, p.registerId, c.id, c.name, ts(p.createdAt), ctx.deviceId],
  );
}

const HANDLERS: Record<string, Handler> = {
  "shift.open": async (tx, ctx, m) => {
    const p = parse(shiftOpenPayloadSchema, m.payload);
    requireRegister(ctx, p.registerId);
    const open = await tx.query("SELECT 1 FROM shifts WHERE register_id = $1 AND closed_at IS NULL AND NOT conflict", [p.registerId]);
    const cashier = await knownCashier(tx, p.cashierId, p.cashierName);
    const conflict = open.rows.length > 0;
    // Penjualan datang lebih dulu (buka shift sempat tertunda): shift pengganti diganti data asli, bukan bentrok kunci.
    const adopted = await tx.query(
      `UPDATE shifts SET cashier_id = $2, cashier_name = $3, label = $4, opened_at = $5, closed_at = NULL, opening_cash = $6, conflict = $7, device_id = $8
        WHERE id = $1 AND conflict AND label IS NULL AND closed_at = opened_at AND opening_cash = 0 AND expected_cash IS NULL RETURNING id`,
      [p.shiftId, cashier.id, cashier.name, p.label, ts(p.openedAt), p.openingCash, conflict, ctx.deviceId],
    );
    if (adopted.rows.length) return;
    // Penjualan tidak boleh hilang: shift yang bentrok tetap diterima dan ditandai untuk ditinjau pemilik.
    await tx.query(
      `INSERT INTO shifts (id, tenant_id, outlet_id, register_id, cashier_id, cashier_name, label, opened_at, opening_cash, conflict, device_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
      [p.shiftId, ctx.tenantId, ctx.outletId, p.registerId, cashier.id, cashier.name, p.label, ts(p.openedAt), p.openingCash, conflict || cashier.replaced, ctx.deviceId],
    );
  },

  "cash.movement": async (tx, ctx, m) => {
    const p = parse(cashMovementPayloadSchema, m.payload);
    requireRegister(ctx, p.registerId);
    const shift = await tx.query("SELECT 1 FROM shifts WHERE id = $1", [p.shiftId]);
    if (!shift.rows.length) {
      // Catatan kas tidak boleh hilang hanya karena shift-nya belum dikenal: shift pengganti (pemilik sebagai kasir) ditandai untuk ditinjau.
      const owner = (await tx.query<{ id: string; name: string }>("SELECT id, name FROM users WHERE role = 'owner' ORDER BY created_at LIMIT 1")).rows[0];
      await createPlaceholderShift(tx, ctx, { shiftId: p.shiftId, registerId: p.registerId, cashierId: owner?.id ?? "", cashierName: owner?.name ?? "", createdAt: p.at });
    }
    await tx.query("INSERT INTO cash_movements (id, tenant_id, shift_id, direction, amount, note, at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING", [p.id, ctx.tenantId, p.shiftId, p.direction, p.amount, p.note, ts(p.at)]);
  },

  "shift.close": async (tx, ctx, m) => {
    const p = parse(shiftClosePayloadSchema, m.payload);
    requireRegister(ctx, p.registerId);
    const shift = (await tx.query<{ opening_cash: string; closed_at: string | null }>("SELECT opening_cash, closed_at FROM shifts WHERE id = $1", [p.shiftId])).rows[0];
    if (!shift) throw new Reject("shift_not_found");
    if (shift.closed_at) throw new Reject("shift_already_closed");
    // Server menghitung ulang saldo seharusnya dengan aturan yang sama dengan klien (packages/shared).
    const txs = (await tx.query<{ method: PayMethod; total: string; status: "completed" | "void" }>("SELECT p.method, t.total, t.status FROM transactions t JOIN payments p ON p.transaction_id = t.id WHERE t.shift_id = $1", [p.shiftId])).rows;
    const moves = (await tx.query<{ direction: "in" | "out"; amount: string }>("SELECT direction, amount FROM cash_movements WHERE shift_id = $1", [p.shiftId])).rows;
    const sum = shiftSummary(Number(shift.opening_cash), txs.map((t) => ({ method: t.method, total: Number(t.total), status: t.status })), moves.map((g) => ({ direction: g.direction, amount: Number(g.amount) })));
    await tx.query("UPDATE shifts SET closed_at = $2, expected_cash = $3, counted_cash = $4, variance = $5 WHERE id = $1", [p.shiftId, ts(p.closedAt), sum.expected, p.countedCash, p.countedCash - sum.expected]);
  },

  "sale.create": async (tx, ctx, m) => {
    const p = parse(salePayloadSchema, m.payload);
    requireRegister(ctx, p.registerId);
    const tz = (await tx.query<{ timezone: string }>("SELECT timezone FROM outlets WHERE id = $1", [ctx.outletId])).rows[0]!.timezone;

    const flags: string[] = [];
    // Penjualan yang sudah terjadi tidak pernah ditolak: shift hilang (mis. buka shift ditolak) atau sudah tertutup tetap diterima, ditandai "perlu ditinjau".
    const shift = (await tx.query<{ closed_ms: string | null }>("SELECT (extract(epoch FROM closed_at) * 1000)::bigint AS closed_ms FROM shifts WHERE id = $1", [p.shiftId])).rows[0];
    if (!shift) {
      await createPlaceholderShift(tx, ctx, p);
      flags.push("shift_missing");
    } else if (shift.closed_ms !== null && Number(shift.closed_ms) < p.createdAt) {
      flags.push("shift_closed");
    }
    const t = cartTotals(p.items.map((i) => ({ unitPrice: i.unitPrice, qty: i.qty })), p.discountPercent);
    if (t.subtotal !== p.subtotal || t.discount !== p.discount || t.total !== p.total || p.payment.amount !== p.total) flags.push("total_mismatch");
    if (p.items.some((i) => i.lineTotal !== i.unitPrice * i.qty)) flags.push("total_mismatch");
    const dupe = await tx.query("SELECT 1 FROM transactions WHERE register_id = $1 AND receipt_no = $2", [p.registerId, p.receiptNo]);
    if (dupe.rows.length) flags.push("receipt_no_duplicate");
    if (Math.abs(m.clientTs - Date.now()) > 24 * 3600_000) flags.push("clock_skew");

    await tx.query(
      `INSERT INTO transactions (id, tenant_id, outlet_id, register_id, shift_id, cashier_id, cashier_name, device_id, receipt_no, discount_percent,
         subtotal, discount, total, business_date, client_created_at, flags)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [p.id, ctx.tenantId, ctx.outletId, p.registerId, p.shiftId, p.cashierId, p.cashierName, ctx.deviceId, p.receiptNo, p.discountPercent, p.subtotal, p.discount, p.total, businessDate(ts(p.createdAt), tz), ts(p.createdAt), [...new Set(flags)]],
    );
    if (flags.includes("shift_missing") || flags.includes("shift_closed")) {
      await tx.query("INSERT INTO audit_log (id, tenant_id, actor_id, actor_name, action, meta, at, device_id) VALUES ($1,$2,$3,$4,'sale_review',$5,$6,$7)", [
        randomUUID(), ctx.tenantId, p.cashierId, p.cashierName, JSON.stringify({ receipt: `#${p.receiptNo}`, total: p.total, reason: flags.includes("shift_missing") ? "shift_missing" : "shift_closed" }), ts(p.createdAt), ctx.deviceId,
      ]);
    }
    for (const i of p.items) {
      await tx.query("INSERT INTO transaction_items (id, tenant_id, transaction_id, product_id, name, detail, unit_price, qty, line_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
        i.id, ctx.tenantId, p.id, i.productId, i.name, i.detail, i.unitPrice, i.qty, i.lineTotal,
      ]);
      for (const mod of i.modifiers) {
        await tx.query("INSERT INTO transaction_item_modifiers (tenant_id, item_id, group_name, option_name, price_delta) VALUES ($1,$2,$3,$4,$5)", [ctx.tenantId, i.id, mod.groupName, mod.optionName, mod.priceDelta]);
      }
    }
    // QRIS statis dikonfirmasi kasir: mutasi lama tanpa `confirmedBy` memakai kasir transaksi.
    const confirmer = p.payment.method === "qris" ? (p.payment.confirmedBy ?? { id: p.cashierId, name: p.cashierName }) : null;
    await tx.query("INSERT INTO payments (tenant_id, transaction_id, method, amount, tendered, reference, provider_ref, confirmed_by, confirmed_by_name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
      ctx.tenantId, p.id, p.payment.method, p.payment.amount, p.payment.tendered, p.payment.reference, p.payment.providerRef ?? null, confirmer?.id ?? null, confirmer?.name ?? null,
    ]);
  },

  "void.request": async (tx, ctx, m) => {
    const p = parse(voidRequestPayloadSchema, m.payload);
    const t = await tx.query("SELECT 1 FROM transactions WHERE id = $1", [p.transactionId]);
    if (!t.rows.length) throw new Reject("transaction_not_found");
    // Void ganda (sudah menunggu atau sudah disetujui) tidak berefek: indeks unik parsial menahannya.
    const ins = await tx.query(
      "INSERT INTO void_requests (id, tenant_id, transaction_id, reason, requested_by, requested_by_name, requested_at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id",
      [p.id, ctx.tenantId, p.transactionId, p.reason, p.requestedBy, p.requestedByName, ts(p.at)],
    );
    return ins.rows.length ? { voidRequested: p.id } : undefined; // hanya permintaan yang benar-benar baru yang diberitahukan
  },

  // Keputusan void wajib membawa bukti PIN pemilik yang diverifikasi server dan hanya berjalan online (POST /void/decide);
  // lewat antrean offline ia tidak bisa membawa bukti, jadi selalu ditolak.
  "void.decide": async () => {
    throw new Reject("owner_proof_required");
  },

  "audit.log": async (tx, ctx, m) => {
    const p = parse(auditPayloadSchema, m.payload);
    await tx.query("INSERT INTO audit_log (id, tenant_id, actor_id, actor_name, action, meta, at, device_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING", [
      p.id, ctx.tenantId, p.actorId, p.actorName, p.action, JSON.stringify(p.meta), ts(p.at), ctx.deviceId,
    ]);
  },
};

async function applyOne(db: SqlRunner, ctx: DeviceContext, m: MutationEnvelope): Promise<{ result: PushResult; after?: AfterCommit }> {
  const handler = HANDLERS[m.type];
  try {
    return await withTenant(db, ctx.tenantId, async (tx): Promise<{ result: PushResult; after?: AfterCommit }> => {
      const ins = await tx.query("INSERT INTO applied_mutations (mutation_id, tenant_id, device_id, device_seq, type, result) VALUES ($1,$2,$3,$4,$5,'applied') ON CONFLICT (mutation_id) DO NOTHING RETURNING mutation_id", [
        m.id, ctx.tenantId, ctx.deviceId, m.seq, m.type,
      ]);
      if (!ins.rows.length) {
        const prev = (await tx.query<{ result: string; reason: string | null }>("SELECT result, reason FROM applied_mutations WHERE mutation_id = $1", [m.id])).rows[0];
        return { result: prev?.result === "rejected" ? { id: m.id, status: "rejected", reason: prev.reason ?? "rejected" } : { id: m.id, status: "duplicate" } };
      }
      if (m.schemaVersion > MUTATION_SCHEMA_VERSION) throw new Reject("schema_version_unsupported");
      if (!handler) throw new Reject("unknown_type");
      const after = await handler(tx, ctx, m);
      return { result: { id: m.id, status: "applied" }, after: after ?? undefined };
    });
  } catch (e) {
    if (!(e instanceof Reject)) throw e;
    await withTenant(db, ctx.tenantId, (tx) =>
      tx.query("INSERT INTO applied_mutations (mutation_id, tenant_id, device_id, device_seq, type, result, reason) VALUES ($1,$2,$3,$4,$5,'rejected',$6) ON CONFLICT (mutation_id) DO NOTHING", [
        m.id, ctx.tenantId, ctx.deviceId, m.seq, m.type, e.message,
      ]),
    );
    return { result: { id: m.id, status: "rejected", reason: e.message } };
  }
}

/** Terapkan batch mutasi berurutan. Setiap mutasi satu transaksi; yang gagal valid ditolak tanpa menghentikan sisanya. */
export async function processPush(db: SqlRunner, ctx: DeviceContext, body: unknown, notifier?: Notifier): Promise<{ ok: true; results: PushResult[] } | { ok: false }> {
  const parsed = pushRequestSchema.safeParse(body);
  if (!parsed.success) return { ok: false };
  const results: PushResult[] = [];
  for (const m of parsed.data.mutations.slice().sort((a, b) => a.seq - b.seq)) {
    const r = await applyOne(db, ctx, m);
    results.push(r.result);
    // Setelah komit; tidak ditunggu agar balasan sinkron tidak bergantung pada layanan push.
    if (r.after?.voidRequested && notifier) void notifier.voidRequested(ctx.tenantId, r.after.voidRequested);
  }
  return { ok: true, results };
}
