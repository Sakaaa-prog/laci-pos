import { db } from "../db/schema";
import { apiFor, handleActivationUrl, refreshSnapshot } from "../sync/device";

/** Dijalankan sekali saat aplikasi dibuka: proses tautan aktivasi, lalu segarkan master data bila online. */
export async function startup(): Promise<void> {
  const api = apiFor(db);
  const out = await handleActivationUrl(db, api, window.location, window.history);
  if (out.status === "none" && navigator.onLine) await refreshSnapshot(db, api);
}
