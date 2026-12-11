import { voidDecideRequestSchema, voidDecideResponseSchema, type VoidDecideResponse } from "@laci/shared";
import { withTenant, type SqlRunner } from "../db/sql";
import type { AuthUser } from "./auth";
import type { DeviceContext } from "./devices";

export class VoidError extends Error {
  constructor(
    readonly status: 400 | 404,
    readonly code: string,
  ) {
    super(code);
  }
}

/**
 * Keputusan void oleh pemilik/manajer yang sudah membuktikan PIN. Satu transaksi basis data: keputusan, status transaksi, dan
 * baris audit. Keputusan ganda tidak berefek (balasan memuat keputusan yang sudah ada). Transaksi tidak pernah dihapus.
 */
export async function decideVoid(db: SqlRunner, ctx: DeviceContext, user: AuthUser, rawBody: unknown): Promise<VoidDecideResponse> {
  const parsed = voidDecideRequestSchema.safeParse(rawBody);
  if (!parsed.success) throw new VoidError(400, "invalid");
  const b = parsed.data;
  return withTenant(db, ctx.tenantId, async (tx) => {
    const req = (
      await tx.query<{ status: "pending" | "approved" | "rejected"; transaction_id: string; reason: string; total: string; decided_by_name: string | null; decided_ms: number | null }>(
        `SELECT v.status, v.transaction_id, v.reason, t.total, v.decided_by_name, (extract(epoch FROM v.decided_at) * 1000)::float8 AS decided_ms
           FROM void_requests v JOIN transactions t ON t.id = v.transaction_id WHERE v.id = $1 AND ($3 OR t.outlet_id = $2) FOR UPDATE OF v`,
        [b.requestId, ctx.outletId, ctx.kind === "owner"],
      )
    ).rows[0];
    if (!req) throw new VoidError(404, "void_request_not_found");
    if (req.status !== "pending") {
      return voidDecideResponseSchema.parse({ status: req.status, decidedByName: req.decided_by_name, decidedAt: req.decided_ms == null ? null : Math.round(Number(req.decided_ms)), applied: false, audit: null });
    }
    const status = b.decision === "approve" ? "approved" : "rejected";
    const at = Date.now();
    await tx.query("UPDATE void_requests SET status = $2, decided_by = $3, decided_by_name = $4, decided_at = to_timestamp($5 / 1000.0) WHERE id = $1", [b.requestId, status, user.id, user.name, at]);
    if (status === "approved") await tx.query("UPDATE transactions SET status = 'void', voided_at = to_timestamp($2 / 1000.0) WHERE id = $1 AND status <> 'void'", [req.transaction_id, at]);
    const action = status === "approved" ? ("void_approve" as const) : ("void_reject" as const);
    const meta = status === "approved" ? { receipt: b.receipt, total: Number(req.total), reason: req.reason } : { receipt: b.receipt };
    await tx.query("INSERT INTO audit_log (id, tenant_id, actor_id, actor_name, action, meta, at, device_id) VALUES ($1,$2,$3,$4,$5,$6,to_timestamp($7 / 1000.0),$8) ON CONFLICT (id) DO NOTHING", [
      b.auditId, ctx.tenantId, user.id, user.name, action, JSON.stringify(meta), at, ctx.deviceId,
    ]);
    return voidDecideResponseSchema.parse({ status, decidedByName: user.name, decidedAt: at, applied: true, audit: { id: b.auditId, at, actorId: user.id, actorName: user.name, action, meta } });
  });
}
