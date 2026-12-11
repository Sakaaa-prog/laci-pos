import { db } from "../db/schema";
import { apiFor, handleActivationUrl } from "../sync/device";
import { startConnectivity } from "../sync/connectivity";
import { startSync } from "../sync/runner";

/** Dijalankan sekali saat aplikasi dibuka: proses tautan aktivasi, lalu jalankan sinkronisasi (kirim antrean + segarkan master data). */
export async function startup(): Promise<void> {
  const api = apiFor(db);
  await handleActivationUrl(db, api, window.location, window.history);
  // Minta penyimpanan permanen agar antrean tidak dibersihkan peramban saat ruang menipis.
  void navigator.storage?.persist?.();
  startConnectivity();
  startSync(db, api);
}
