import { db } from "../db/schema";
import { apiFor, handleActivationUrl } from "../sync/device";
import { startSync } from "../sync/runner";

/** Dijalankan sekali saat aplikasi dibuka: proses tautan aktivasi, lalu jalankan sinkronisasi (kirim antrean + segarkan master data). */
export async function startup(): Promise<void> {
  const api = apiFor(db);
  await handleActivationUrl(db, api, window.location, window.history);
  startSync(db, api);
}
