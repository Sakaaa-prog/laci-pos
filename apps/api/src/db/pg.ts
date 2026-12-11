import pg from "pg";
import type { SqlRunner } from "./sql";

// int8 (bigint) sebagai number: uang dalam rupiah tidak melewati 2^53.
pg.types.setTypeParser(20, (v) => Number(v));

function runnerOf(q: { query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }> }, tx: SqlRunner["transaction"]): SqlRunner {
  return {
    query: async (text, params) => ({ rows: (await q.query(text, params)).rows as never }),
    exec: async (text) => {
      await q.query(text);
    },
    transaction: tx,
  };
}

/** Bungkus pg.Pool menjadi SqlRunner. Transaksi memakai satu koneksi khusus. */
export function createPgRunner(connectionString: string): SqlRunner & { close(): Promise<void> } {
  const pool = new pg.Pool({ connectionString, max: 10 });
  const base = runnerOf(pool, async (fn) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const inner: SqlRunner = runnerOf(client, (nested) => nested(inner));
      const out = await fn(inner);
      await client.query("COMMIT");
      return out;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });
  return { ...base, close: () => pool.end() };
}
