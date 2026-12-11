/** Antarmuka minimal yang dipenuhi pg.Pool dan PGlite, supaya kode basis data sama di produksi dan uji. */
export interface SqlRunner {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
  /** Jalankan satu atau beberapa pernyataan tanpa parameter. */
  exec(text: string): Promise<void>;
  /** Jalankan `fn` pada satu koneksi dalam satu transaksi; rollback bila `fn` melempar galat. */
  transaction<T>(fn: (tx: SqlRunner) => Promise<T>): Promise<T>;
}

/**
 * Jalankan `fn` sebagai peran aplikasi `laci_app` dengan `app.tenant_id` terpasang, sehingga RLS berlaku.
 * Semua akses data tenant dari API harus lewat fungsi ini.
 */
export function withTenant<T>(db: SqlRunner, tenantId: string, fn: (tx: SqlRunner) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE laci_app");
    await tx.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    return fn(tx);
  });
}
