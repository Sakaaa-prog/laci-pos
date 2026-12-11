/** Penghitung sinkronisasi di memori untuk pemantauan. Dikeluarkan sebagai teks gaya Prometheus lewat `/ops/metrics`. */
export interface SyncMetrics {
  batches: number;
  applied: number;
  duplicate: number;
  rejected: number;
  rejectedByReason: Record<string, number>;
  rateLimited: number;
  errors: number;
}

export const newMetrics = (): SyncMetrics => ({ batches: 0, applied: 0, duplicate: 0, rejected: 0, rejectedByReason: {}, rateLimited: 0, errors: 0 });

export function recordPush(m: SyncMetrics, results: { status: string; reason?: string }[]) {
  m.batches++;
  for (const r of results) {
    if (r.status === "applied") m.applied++;
    else if (r.status === "duplicate") m.duplicate++;
    else {
      m.rejected++;
      const k = r.reason ?? "unknown";
      m.rejectedByReason[k] = (m.rejectedByReason[k] ?? 0) + 1;
    }
  }
}

export function renderMetrics(m: SyncMetrics): string {
  const lines = [
    "# Mutasi sinkron sejak proses mulai",
    `laci_sync_batches_total ${m.batches}`,
    `laci_sync_applied_total ${m.applied}`,
    `laci_sync_duplicate_total ${m.duplicate}`,
    `laci_sync_rejected_total ${m.rejected}`,
    `laci_sync_errors_total ${m.errors}`,
    `laci_http_rate_limited_total ${m.rateLimited}`,
    ...Object.entries(m.rejectedByReason).map(([r, n]) => `laci_sync_rejected_reason_total{reason="${r.replace(/[^a-z0-9_]/gi, "_")}"} ${n}`),
  ];
  return lines.join("\n") + "\n";
}
