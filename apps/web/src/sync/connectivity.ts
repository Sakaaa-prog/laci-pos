import { useSyncExternalStore } from "react";

/**
 * Status koneksi sungguhan. `navigator.onLine` tidak andal (tetap true saat tanpa internet di balik Wi-Fi),
 * jadi status ditentukan oleh hasil permintaan jaringan nyata: setiap panggilan API dan pemeriksaan berkala
 * ke /health melaporkan berhasil atau gagal.
 */
let online = typeof navigator === "undefined" ? true : navigator.onLine;
const listeners = new Set<() => void>();

export const getOnline = () => online;
export function setOnline(v: boolean) {
  if (v === online) return;
  online = v;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useConnectivity = (): boolean => useSyncExternalStore(subscribe, getOnline, getOnline);

/** Satu pemeriksaan: jawaban HTTP apa pun berarti jaringan hidup; galat atau waktu habis berarti offline. */
export async function probe(fetchImpl: typeof fetch = (...a) => fetch(...a), url = "/health", timeoutMs = 3000): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    await fetchImpl(url, { cache: "no-store", signal: ctrl.signal });
    setOnline(true);
    return true;
  } catch {
    setOnline(false);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Pantau koneksi: event browser memicu pemeriksaan segera, ditambah pemeriksaan berkala. */
export function startConnectivity(intervalMs = 8000): () => void {
  const check = () => void probe();
  const onOffline = () => setOnline(false);
  window.addEventListener("online", check);
  window.addEventListener("offline", onOffline);
  document.addEventListener("visibilitychange", () => !document.hidden && check());
  const timer = setInterval(check, intervalMs);
  check();
  return () => {
    window.removeEventListener("online", check);
    window.removeEventListener("offline", onOffline);
    clearInterval(timer);
  };
}
