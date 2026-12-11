import type { LaciDB } from "../db/schema";
import type { Api } from "./api";
import { flush } from "./engine";
import { getDevice, refreshSnapshot } from "./device";

let kickFn: () => void = () => {};
/** Minta pengiriman segera (dipanggil setelah mutasi baru masuk outbox). */
export const kickSync = () => kickFn();

/** Pemicu sinkronisasi: awal aplikasi, event online, timer, dan kickSync. Mengembalikan fungsi penghenti. */
export function startSync(db: LaciDB, api: Api, intervalMs = 15_000): () => void {
  let stopped = false;
  const tick = async () => {
    if (stopped || !(await getDevice(db))) return;
    const r = await flush(db, api);
    if (!r.failed) await refreshSnapshot(db, api);
  };
  kickFn = () => void tick();
  const onOnline = () => void tick();
  window.addEventListener("online", onOnline);
  const timer = setInterval(() => void tick(), intervalMs);
  void tick();
  return () => {
    stopped = true;
    window.removeEventListener("online", onOnline);
    clearInterval(timer);
  };
}
