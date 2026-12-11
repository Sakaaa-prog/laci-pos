import { monthlyReportSchema, ownerReportSchema, type MonthlyReport, type OwnerPeriod, type OwnerReport } from "@laci/shared";
import { withTenant, type SqlRunner } from "../db/sql";
import type { DeviceContext } from "./devices";

/**
 * Ringkasan bisnis lintas gerai untuk HP pemilik, dihitung server dari data transaksi. "Hari ini" dan "7 hari"
 * memakai tanggal bisnis di zona waktu tiap gerai. Transaksi void tidak dihitung.
 */
export async function buildOwnerReport(db: SqlRunner, ctx: DeviceContext): Promise<OwnerReport> {
  return withTenant(db, ctx.tenantId, async (tx) => {
    const q = async <T>(sql: string, p: unknown[] = []) => (await tx.query<T>(sql, p)).rows;
    const outlets = await q<{ id: string; name: string; timezone: string }>("SELECT id, name, timezone FROM outlets ORDER BY name");

    const period = async (o: { id: string; timezone: string }, days: number): Promise<OwnerPeriod> => {
      const range = "((now() AT TIME ZONE $2)::date - ($3::int - 1))";
      const p = [o.id, o.timezone, days];
      const t = (await q<{ omzet: string; trx: string }>(`SELECT COALESCE(sum(total), 0) AS omzet, count(*) AS trx FROM transactions WHERE outlet_id = $1 AND status <> 'void' AND business_date >= ${range}`, p))[0]!;
      const best = (
        await q<{ name: string; qty: string }>(
          `SELECT i.name, sum(i.qty) AS qty FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id
            WHERE t.outlet_id = $1 AND t.status <> 'void' AND t.business_date >= ${range} GROUP BY i.name ORDER BY sum(i.qty) DESC, i.name LIMIT 1`,
          p,
        )
      )[0];
      const cash = (
        await q<{ count: string; short: string; over: string }>(
          `SELECT count(*) AS count, COALESCE(sum(-variance) FILTER (WHERE variance < 0), 0) AS short, COALESCE(sum(variance) FILTER (WHERE variance > 0), 0) AS over
             FROM shifts WHERE outlet_id = $1 AND closed_at IS NOT NULL AND variance <> 0 AND (closed_at AT TIME ZONE $2)::date >= ${range}`,
          p,
        )
      )[0]!;
      return { omzet: Number(t.omzet), trx: Number(t.trx), best: best ? { name: best.name, qty: Number(best.qty) } : null, cash: { count: Number(cash.count), short: Number(cash.short), over: Number(cash.over) } };
    };

    const result: OwnerReport = { outlets: [], shortfalls: [], pendingVoids: [] };
    for (const o of outlets) {
      result.outlets.push({ id: o.id, name: o.name, today: await period(o, 1), week: await period(o, 7) });
      for (const s of await q<{ cashier_name: string; variance: string }>("SELECT cashier_name, variance FROM shifts WHERE outlet_id = $1 AND closed_at IS NOT NULL AND variance < 0 AND (closed_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date ORDER BY closed_at", [o.id, o.timezone])) {
        result.shortfalls.push({ outlet: o.name, cashier: s.cashier_name, amount: -Number(s.variance) });
      }
      const pv = (await q<{ n: string }>("SELECT count(*) AS n FROM void_requests v JOIN transactions t ON t.id = v.transaction_id WHERE t.outlet_id = $1 AND v.status = 'pending' AND (v.requested_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date", [o.id, o.timezone]))[0]!;
      if (Number(pv.n) > 0) result.pendingVoids.push({ outlet: o.name, count: Number(pv.n) });
    }
    result.outlets.sort((a, b) => b.today.omzet - a.today.omzet || a.name.localeCompare(b.name));
    return ownerReportSchema.parse(result);
  });
}

/**
 * Omzet bulanan tahun berjalan, dihitung server dari transaksi (void tidak dihitung). Tahun dan bulan berjalan
 * mengikuti zona waktu gerai perangkat; perangkat laci melihat gerainya sendiri, HP pemilik melihat semua gerai.
 */
export async function buildMonthlyReport(db: SqlRunner, ctx: DeviceContext): Promise<MonthlyReport> {
  return withTenant(db, ctx.tenantId, async (tx) => {
    const tz = (await tx.query<{ timezone: string }>("SELECT timezone FROM outlets WHERE id = $1", [ctx.outletId])).rows[0]!.timezone;
    const now = (await tx.query<{ y: number; m: number }>("SELECT extract(year FROM (now() AT TIME ZONE $1))::int AS y, extract(month FROM (now() AT TIME ZONE $1))::int AS m", [tz])).rows[0]!;
    const outlet = ctx.kind === "owner" ? null : ctx.outletId;
    const rows = (
      await tx.query<{ m: number; total: string }>(
        `SELECT extract(month FROM business_date)::int AS m, sum(total) AS total FROM transactions
          WHERE status <> 'void' AND ($1::uuid IS NULL OR outlet_id = $1) AND extract(year FROM business_date) = $2 GROUP BY 1`,
        [outlet, now.y],
      )
    ).rows;
    const months = Array<number>(12).fill(0);
    for (const r of rows) months[r.m - 1] = Number(r.total);
    return monthlyReportSchema.parse({ year: now.y, currentMonth: now.m, months });
  });
}
