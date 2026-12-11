import { MUTATION_SCHEMA_VERSION } from "@laci/shared";
import type { LaciDB } from "../db/schema";

/**
 * Tambahkan mutasi ke outbox. Wajib dipanggil di dalam transaksi Dexie yang sama dengan perubahan data lokal
 * (tabel `outbox` harus ikut di daftar tabel transaksi), supaya tidak ada keadaan setengah tersimpan.
 */
export async function enqueue(db: LaciDB, type: string, payload: unknown, id: string = crypto.randomUUID()): Promise<string> {
  await db.outbox.add({ id, type, payload, clientTs: Date.now(), schemaVersion: MUTATION_SCHEMA_VERSION });
  return id;
}
