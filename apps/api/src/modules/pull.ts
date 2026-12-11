import { PULL_WINDOW_DAYS, pullResponseSchema, PULLED_AUDIT_ACTIONS, type PullResponse } from "@laci/shared";
import { withTenant, type SqlRunner } from "../db/sql";
import type { DeviceContext } from "./devices";

const LIMIT = 1000;
type Row = Record<string, unknown>;
const MS = (col: string) => `(extract(epoch FROM ${col}) * 1000)::float8`;

/**
 * Perubahan fakta gerai perangkat sejak `since` (ms, jam server). Baris yang berubah (void disetujui, shift ditutup, keputusan void)
 * ikut karena `updated_at` diperbarui trigger. Tarikan pertama dibatasi 30 hari. Bila satu jenis data mencapai batas halaman,
 * `more` menyala dan kursor berhenti di baris terakhir halaman itu.
 */
export async function pullChanges(db: SqlRunner, ctx: DeviceContext, since: number): Promise<PullResponse> {
  return withTenant(db, ctx.tenantId, async (tx) => {
    const q = async (sql: string, p: unknown[]) => (await tx.query<Row>(sql, p)).rows;
    const start = Number((await q(`SELECT ${MS("clock_timestamp()")} AS now`, []))[0]!.now);
    const from = Math.max(since, start - PULL_WINDOW_DAYS * 86_400_000);
    const T = "to_timestamp($2::float8 / 1000.0)";
    let cursor = Math.floor(start);
    let more = false;
    const capped = (rows: Row[], timeKey: string) => {
      if (rows.length < LIMIT) return;
      more = true;
      cursor = Math.min(cursor, Math.floor(Number(rows[rows.length - 1]![timeKey])));
    };

    const txRows = await q(
      `SELECT t.id, t.shift_id, t.register_id, t.receipt_no, t.cashier_id, t.cashier_name, ${MS("t.client_created_at")} AS created_ms, t.discount_percent, t.subtotal, t.discount, t.total, t.status,
              p.method, p.reference, p.tendered, ${MS("t.updated_at")} AS upd
         FROM transactions t JOIN payments p ON p.transaction_id = t.id
        WHERE t.outlet_id = $1 AND t.updated_at >= ${T} ORDER BY t.updated_at, t.id LIMIT ${LIMIT}`,
      [ctx.outletId, from],
    );
    capped(txRows, "upd");
    const ids = txRows.map((r) => r.id);
    const items = ids.length ? await q("SELECT id, transaction_id, product_id, name, detail, unit_price, qty, line_total FROM transaction_items WHERE transaction_id = ANY($1::uuid[]) ORDER BY id", [ids]) : [];
    const mods = items.length ? await q("SELECT item_id, group_name, option_name, price_delta FROM transaction_item_modifiers WHERE item_id = ANY($1::uuid[]) ORDER BY id", [items.map((i) => i.id)]) : [];

    const voidRows = await q(
      `SELECT v.id, v.transaction_id, v.reason, v.requested_by, v.requested_by_name, ${MS("v.requested_at")} AS req_ms, v.status, v.decided_by, v.decided_by_name,
              ${MS("v.decided_at")} AS dec_ms, ${MS("v.updated_at")} AS upd
         FROM void_requests v JOIN transactions t ON t.id = v.transaction_id
        WHERE t.outlet_id = $1 AND v.updated_at >= ${T} ORDER BY v.updated_at, v.id LIMIT ${LIMIT}`,
      [ctx.outletId, from],
    );
    capped(voidRows, "upd");
    const shiftRows = await q(
      `SELECT id, cashier_id, cashier_name, label, register_id, ${MS("opened_at")} AS opened_ms, ${MS("closed_at")} AS closed_ms, opening_cash, counted_cash, expected_cash, ${MS("updated_at")} AS upd
         FROM shifts WHERE outlet_id = $1 AND updated_at >= ${T} ORDER BY updated_at, id LIMIT ${LIMIT}`,
      [ctx.outletId, from],
    );
    capped(shiftRows, "upd");
    const cashRows = await q(
      `SELECT c.id, c.shift_id, c.direction, c.amount, c.note, ${MS("c.at")} AS at_ms, ${MS("c.updated_at")} AS upd
         FROM cash_movements c JOIN shifts s ON s.id = c.shift_id
        WHERE s.outlet_id = $1 AND c.updated_at >= ${T} ORDER BY c.updated_at, c.id LIMIT ${LIMIT}`,
      [ctx.outletId, from],
    );
    capped(cashRows, "upd");
    const auditRows = await q(
      `SELECT id, ${MS("at")} AS at_ms, actor_id, actor_name, action, meta, ${MS("received_at")} AS upd
         FROM audit_log WHERE received_at >= ${T} AND action = ANY($3::text[])
          AND device_id IN (SELECT id FROM devices WHERE outlet_id = $1) ORDER BY received_at, id LIMIT ${LIMIT}`,
      [ctx.outletId, from, [...PULLED_AUDIT_ACTIONS]],
    );
    capped(auditRows, "upd");

    const n = (v: unknown) => Number(v);
    const nn = (v: unknown) => (v == null ? null : Number(v));
    return pullResponseSchema.parse({
      cursor,
      more,
      transactions: txRows.map((t) => ({
        id: t.id, shiftId: t.shift_id, registerId: t.register_id, receiptNo: n(t.receipt_no), cashierId: t.cashier_id, cashierName: t.cashier_name, createdAt: n(t.created_ms),
        discountPercent: n(t.discount_percent), subtotal: n(t.subtotal), discount: n(t.discount), total: n(t.total), status: t.status, method: t.method, reference: t.reference, tendered: nn(t.tendered),
        items: items.filter((i) => i.transaction_id === t.id).map((i) => ({
          id: i.id, productId: i.product_id, name: i.name, detail: i.detail, unitPrice: n(i.unit_price), qty: n(i.qty), lineTotal: n(i.line_total),
          modifiers: mods.filter((m) => m.item_id === i.id).map((m) => ({ groupName: m.group_name, optionName: m.option_name, priceDelta: n(m.price_delta) })),
        })),
      })),
      voidRequests: voidRows.map((v) => ({
        id: v.id, transactionId: v.transaction_id, reason: v.reason, requestedBy: v.requested_by, requestedByName: v.requested_by_name, requestedAt: n(v.req_ms), status: v.status,
        decidedBy: v.decided_by ?? null, decidedByName: v.decided_by_name ?? null, decidedAt: nn(v.dec_ms),
      })),
      shifts: shiftRows.map((s) => ({
        id: s.id, userId: s.cashier_id, userName: s.cashier_name, label: s.label ?? null, registerId: s.register_id, openedAt: n(s.opened_ms), closedAt: nn(s.closed_ms),
        openingCash: n(s.opening_cash), countedCash: nn(s.counted_cash), expectedCash: nn(s.expected_cash),
      })),
      cashMovements: cashRows.map((c) => ({ id: c.id, shiftId: c.shift_id, direction: c.direction, amount: n(c.amount), note: c.note, at: n(c.at_ms) })),
      audit: auditRows.map((a) => ({ id: a.id, at: n(a.at_ms), actorId: a.actor_id ?? null, actorName: a.actor_name, action: a.action, meta: a.meta })),
    });
  });
}
