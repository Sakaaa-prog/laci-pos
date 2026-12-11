import type { LaciDB } from "../db/schema";
import type { Api } from "./api";
import { flush } from "./engine";
import { getDevice, refreshSnapshot } from "./device";
import { pullChanges } from "./pull";

let kickFn: () => void = () => {};
/** Minta pengiriman segera (dipanggil setelah mutasi baru masuk outbox). */
export const kickSync = () => kickFn();

/** Jeda percobaan ulang: 2 dtk, 4, 8, ... maksimal 60 dtk setelah gagal; jeda normal bila berhasil. */
export function nextDelay(failures: number, normalMs: number): number {
  return failures === 0 ? normalMs : Math.min(60_000, 2000 * 2 ** (failures - 1));
}

/** Pemicu sinkronisasi: awal aplikasi, event online, kickSync, dan timer dengan backoff. Mengembalikan fungsi penghenti. */
export function startSync(db: LaciDB, api: Api, normalMs = 15_000): () => void {
  let stopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;

  const schedule = () => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void tick(), nextDelay(failures, normalMs));
  };
  const tick = async () => {
    if (stopped || busy) return;
    busy = true;
    try {
      if (await getDevice(db)) {
        const r = await flush(db, api);
        if (r.failed) failures++;
        else {
          failures = 0;
          await refreshSnapshot(db, api);
          await pullChanges(db, api);
        }
      }
    } finally {
      busy = false;
      schedule();
    }
  };
  kickFn = () => void tick();
  const onOnline = () => {
    failures = 0;
    void tick();
  };
  window.addEventListener("online", onOnline);
  void tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener("online", onOnline);
  };
}
