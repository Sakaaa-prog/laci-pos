import { PGlite } from "@electric-sql/pglite";
import type { SqlRunner } from "./db/sql";

/** Postgres sungguhan (WASM) dalam memori untuk uji; mendukung RLS, trigger, dan indeks parsial. */
export async function createTestDb(): Promise<SqlRunner & { close(): Promise<void> }> {
  const pg = new PGlite();
  await pg.waitReady;
  return {
    query: async (text, params) => {
      const r = await pg.query(text, params as unknown[]);
      return { rows: r.rows as never };
    },
    exec: async (text) => {
      await pg.exec(text);
    },
    close: () => pg.close(),
  };
}
