/** Penutupan server yang rapi: berhenti menerima permintaan baru, menunggu yang berjalan selesai, lalu menutup basis data. */
export interface ClosableServer {
  close(cb?: (err?: Error) => void): unknown;
  closeIdleConnections?(): void;
  closeAllConnections?(): void;
}
/** Keadaan bersama dengan aplikasi: bila `shuttingDown`, `/health/ready` menjawab 503 agar penyeimbang beban berhenti mengirim lalu lintas. */
export interface Lifecycle {
  shuttingDown: boolean;
}

export interface ShutdownOptions {
  server: ClosableServer;
  db: { close(): Promise<void> };
  lifecycle: Lifecycle;
  /** Batas menunggu permintaan berjalan (bawaan 10 dtk); lewat itu sambungan dipaksa tutup dan keluar dengan kode 1. */
  timeoutMs?: number;
  exit?: (code: number) => void;
  log?: (o: Record<string, unknown>) => void;
}

export function createShutdown(o: ShutdownOptions): (signal: string) => Promise<void> {
  const log = o.log ?? ((x) => console.log(JSON.stringify({ ts: new Date().toISOString(), ...x })));
  const exit = o.exit ?? ((code: number) => process.exit(code));
  let running: Promise<void> | null = null;
  return (signal) => {
    if (running) return running;
    o.lifecycle.shuttingDown = true;
    log({ evt: "server.shutdown.start", signal });
    running = (async () => {
      let code = 0;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          code = 1;
          log({ evt: "server.shutdown.timeout" });
          o.server.closeAllConnections?.();
          resolve();
        }, o.timeoutMs ?? 10_000);
        o.server.close((err) => {
          if (err) code = 1;
          clearTimeout(timer);
          resolve();
        });
        o.server.closeIdleConnections?.();
      });
      try {
        await o.db.close();
      } catch {
        code = 1;
      }
      log({ evt: "server.shutdown.done", code });
      exit(code);
    })();
    return running;
  };
}
