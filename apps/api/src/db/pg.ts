import pg from "pg";
import type { SqlRunner } from "./sql";

/** Bungkus pg.Pool menjadi SqlRunner. `exec` memakai satu koneksi per pemanggilan. */
export function createPgRunner(connectionString: string): SqlRunner & { close(): Promise<void> } {
  const pool = new pg.Pool({ connectionString, max: 10 });
  return {
    query: async (text, params) => {
      const r = await pool.query(text, params as unknown[]);
      return { rows: r.rows };
    },
    exec: async (text) => {
      await pool.query(text);
    },
    close: () => pool.end(),
  };
}
