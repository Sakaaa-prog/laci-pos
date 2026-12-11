import type { PushSubscribeRequest } from "@laci/shared";
import type { Api } from "./api";

export type PushState = "unsupported" | "default" | "denied" | "granted";

/** Teks baru (disetujui, ARCHITECTURE 9.3) untuk baris pengaturan notifikasi di HP pemilik. */
export const PUSH_TEXT = {
  prompt: "Aktifkan pemberitahuan void",
  enable: "Aktifkan",
  blocked: "Pemberitahuan diblokir. Aktifkan lewat pengaturan situs di peramban.",
} as const;

/** Keadaan izin notifikasi; "unsupported" bila peramban tidak punya service worker, Push API, atau Notification (mis. alamat HTTP biasa). */
export function pushState(): PushState {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return Notification.permission === "granted" ? "granted" : Notification.permission === "denied" ? "denied" : "default";
}

export function keyToBytes(base64Url: string): Uint8Array {
  const pad = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob((base64Url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const same = (a: ArrayBuffer | null, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((v, i) => v === b[i]);

/** Service worker belum tentu ada (server dev tanpa PWA); jangan menggantung. */
async function registration(timeoutMs = 4000): Promise<ServiceWorkerRegistration | null> {
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), timeoutMs))]);
}

/**
 * Pastikan peramban berlangganan dengan kunci server saat ini, lalu daftarkan ke server (butuh online dan bukti PIN).
 * Langganan lama dengan kunci lain (server dev dimulai ulang) diganti. Mengembalikan false bila tidak dapat dikerjakan.
 */
export async function subscribeToPush(api: Api): Promise<boolean> {
  if (pushState() !== "granted") return false;
  const reg = await registration();
  if (!reg) return false;
  const keyBytes = keyToBytes(await api.pushKey());
  let sub = await reg.pushManager.getSubscription();
  if (sub && !same(sub.options.applicationServerKey, keyBytes)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes as BufferSource });
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys.auth) return false;
  await api.pushSubscribe({ endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } } satisfies PushSubscribeRequest);
  return true;
}

/** Ketukan "Aktifkan": minta izin (harus dari gestur pengguna), lalu berlangganan bila diizinkan. */
export async function enablePush(api: Api): Promise<PushState> {
  if (pushState() === "unsupported") return "unsupported";
  await Notification.requestPermission();
  const s = pushState();
  if (s === "granted") await subscribeToPush(api).catch(() => false);
  return s;
}
