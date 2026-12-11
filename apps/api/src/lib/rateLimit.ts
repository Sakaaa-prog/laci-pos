import type { MiddlewareHandler } from "hono";

export interface Limiter {
  /** Benar bila permintaan masih di bawah batas pada jendela ini. */
  hit(key: string, now?: number): { ok: boolean; retryAfterSec: number };
}

/** Pembatas laju jendela tetap, di memori. Cukup untuk satu proses API; pindah ke penyimpanan bersama bila API diskalakan keluar. */
export function createLimiter(limit: number, windowMs: number): Limiter {
  const buckets = new Map<string, { start: number; n: number }>();
  return {
    hit(key, now = Date.now()) {
      if (buckets.size > 10_000) for (const [k, b] of buckets) if (now - b.start >= windowMs) buckets.delete(k);
      const b = buckets.get(key);
      if (!b || now - b.start >= windowMs) {
        buckets.set(key, { start: now, n: 1 });
        return { ok: true, retryAfterSec: 0 };
      }
      b.n++;
      return { ok: b.n <= limit, retryAfterSec: Math.max(1, Math.ceil((b.start + windowMs - now) / 1000)) };
    },
  };
}

/** Middleware: 429 dengan Retry-After bila batas terlampaui. Klien menganggapnya galat sementara dan mengulang dengan backoff; tidak ada data yang diproses. */
export function rateLimit(limiter: Limiter, keyOf: (c: Parameters<MiddlewareHandler>[0]) => string): MiddlewareHandler {
  return async (c, next) => {
    const r = limiter.hit(keyOf(c));
    if (!r.ok) {
      c.header("Retry-After", String(r.retryAfterSec));
      return c.json({ error: "rate_limited" }, 429);
    }
    await next();
  };
}
