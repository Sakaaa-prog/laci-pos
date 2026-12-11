import { PGlite } from "@electric-sql/pglite";
import type { SqlRunner } from "./db/sql";

type Q = { query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; exec: (text: string) => Promise<unknown> };

function wrap(q: Q, transaction: SqlRunner["transaction"]): SqlRunner {
  return {
    query: async (text, params) => ({ rows: (await q.query(text, params)).rows as never }),
    exec: async (text) => {
      await q.exec(text);
    },
    transaction,
  };
}

/** Postgres sungguhan (WASM) dalam memori untuk uji; mendukung RLS, peran, trigger, dan indeks parsial. */
export async function createTestDb(): Promise<SqlRunner & { close(): Promise<void> }> {
  const pg = new PGlite();
  await pg.waitReady;
  const base = wrap(pg as unknown as Q, (fn) =>
    pg.transaction(async (t) => {
      const inner: SqlRunner = wrap(t as unknown as Q, (nested) => nested(inner));
      return fn(inner);
    }),
  );
  return { ...base, close: () => pg.close() };
}
