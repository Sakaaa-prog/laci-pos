import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SqlRunner } from "./sql";

/** Kunci penasihat PostgreSQL untuk migrasi ("LACI" dalam heksadesimal). */
const MIGRATION_LOCK = 0x4c414349;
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
    let skipped = false;
    try {
      await db.transaction(async (tx) => {
        // Kunci penasihat: dua instance yang migrasi bersamaan bergantian; yang kedua mendapati berkas sudah tercatat dan melewatinya.
        await tx.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
        if ((await tx.query("SELECT 1 FROM schema_migrations WHERE name = $1", [f])).rows.length) {
          skipped = true;
          return;
        }
        await tx.exec(readFileSync(join(dir, f), "utf8"));
        await tx.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
      });
    } catch (e) {
      throw new Error(`Migrasi ${f} gagal: ${(e as Error).message}`);
    }
    if (!skipped) applied.push(f);
  }
  return applied;
}
