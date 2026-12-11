/** Antarmuka minimal yang dipenuhi pg.Pool dan PGlite, supaya kode basis data sama di produksi dan uji. */
export interface SqlRunner {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(text: string): Promise<void>;
}
