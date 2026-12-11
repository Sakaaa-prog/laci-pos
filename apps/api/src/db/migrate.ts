import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SqlRunner } from "./sql";

export const MIGRATIONS_DIR = join(import.meta.dirname, "migrations");

/** Terapkan berkas `NNNN_nama.sql` berurutan, tiap berkas sekali, dicatat di `schema_migrations`. */
export async function migrate(db: SqlRunner, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const done = new Set((await db.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  const files = readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  const applied: string[] = [];
  for (const f of files) {
    if (done.has(f)) continue;
    try {
      await db.transaction(async (tx) => {
        await tx.exec(readFileSync(join(dir, f), "utf8"));
        await tx.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
      });
    } catch (e) {
      throw new Error(`Migrasi ${f} gagal: ${(e as Error).message}`);
    }
    applied.push(f);
  }
  return applied;
}
