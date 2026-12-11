import type { MutationEnvelope } from "@laci/shared";
import type { LaciDB, OutboxRow } from "../db/schema";
import type { Api } from "./api";

const BATCH = 50;
const running = new WeakSet<LaciDB>();

const toEnvelope = (r: OutboxRow): MutationEnvelope => ({ id: r.id, seq: r.seq!, type: r.type, clientTs: r.clientTs, schemaVersion: r.schemaVersion, payload: r.payload });

export interface FlushResult {
  sent: number;
  rejected: number;
  /** Ada galat jaringan atau server; sisa antrean tetap utuh dan dicoba lagi. */
  failed: boolean;
}

/**
 * Kirim outbox berurutan. Satu penerbangan per basis data. Mutasi applied/duplicate dihapus dari antrean;
 * rejected dipindah ke tabel `rejected` ("perlu tindakan"). Galat jaringan menghentikan pengiriman tanpa kehilangan data.
 */
export async function flush(db: LaciDB, api: Api): Promise<FlushResult> {
  const out: FlushResult = { sent: 0, rejected: 0, failed: false };
  if (running.has(db)) return out;
  running.add(db);
  try {
    for (;;) {
      const rows = await db.outbox.orderBy("seq").limit(BATCH).toArray();
      if (!rows.length) break;
      let results;
      try {
        results = await api.push(rows.map(toEnvelope));
      } catch {
        out.failed = true;
        break;
      }
      const byId = new Map(results.map((r) => [r.id, r]));
      let progressed = false;
      for (const row of rows) {
        const r = byId.get(row.id);
        if (!r) continue; // tidak dijawab: tetap di antrean
        progressed = true;
        await db.transaction("rw", [db.outbox, db.rejected, db.transactions], async () => {
          await db.outbox.delete(row.seq!);
          if (r.status === "rejected") {
            await db.rejected.put({ mutationId: row.id, type: row.type, reason: r.reason ?? "rejected", payload: row.payload, at: Date.now() });
            if (row.type === "sale.create") await db.transactions.update((row.payload as { id: string }).id, { sync: "rejected" });
          } else if (row.type === "sale.create") {
            await db.transactions.update((row.payload as { id: string }).id, { sync: "synced" });
          }
        });
        if (r.status === "rejected") out.rejected++;
        else out.sent++;
      }
      if (!progressed) {
        out.failed = true;
        break;
      }
    }
  } finally {
    running.delete(db);
  }
  return out;
}
