import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Api } from "./api";
import { keyToBytes, PUSH_TEXT, pushState, subscribeToPush } from "./pushClient";

// kunci publik contoh (65 byte, base64url)
const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBxeNVRL5LH0GQqASRKo";
const bytes = keyToBytes(KEY);

let permission: NotificationPermission;
let existing: { options: { applicationServerKey: ArrayBuffer | null }; unsubscribe: () => Promise<boolean>; toJSON: () => unknown } | null;
const subscribe = vi.fn();
const mkSub = (key: Uint8Array) => ({ options: { applicationServerKey: key.buffer.slice(0) as ArrayBuffer }, unsubscribe: vi.fn(async () => true), toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "pppppppppppp", auth: "aaaaaaaaaa" } }) });
const api = () => ({ pushKey: vi.fn(async () => KEY), pushSubscribe: vi.fn(async () => undefined) }) as unknown as Api & { pushKey: ReturnType<typeof vi.fn>; pushSubscribe: ReturnType<typeof vi.fn> };

function stubBrowser() {
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => existing, subscribe } }) } });
  Object.defineProperty(window, "PushManager", { configurable: true, value: class {} });
  Object.defineProperty(window, "Notification", { configurable: true, value: { get permission() { return permission; }, requestPermission: vi.fn() } });
}
function unstubBrowser() {
  delete (navigator as unknown as Record<string, unknown>).serviceWorker;
  delete (window as unknown as Record<string, unknown>).PushManager;
  delete (window as unknown as Record<string, unknown>).Notification;
}

beforeEach(() => {
  permission = "default";
  existing = null;
  subscribe.mockReset();
  subscribe.mockImplementation(async () => mkSub(bytes));
});
afterEach(unstubBrowser);

describe("notifikasi push di klien", () => {
  it("teks baris pengaturan sesuai yang disetujui", () => {
    expect(PUSH_TEXT).toEqual({ prompt: "Aktifkan pemberitahuan void", enable: "Aktifkan", blocked: "Pemberitahuan diblokir. Aktifkan lewat pengaturan situs di peramban." });
  });

  it("keadaan: tidak didukung tanpa service worker/Push API; default, ditolak, diizinkan", () => {
    expect(pushState()).toBe("unsupported");
    stubBrowser();
    expect(pushState()).toBe("default");
    permission = "denied";
    expect(pushState()).toBe("denied");
    permission = "granted";
    expect(pushState()).toBe("granted");
  });

  it("kunci base64url diubah ke byte (65 byte untuk P-256)", () => {
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(0x04);
  });

  it("tanpa izin tidak berlangganan dan tidak menghubungi server", async () => {
    stubBrowser();
    const a = api();
    expect(await subscribeToPush(a)).toBe(false);
    expect(a.pushKey).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("izin ada: berlangganan dengan kunci server lalu mendaftarkan ke server", async () => {
    stubBrowser();
    permission = "granted";
    const a = api();
    expect(await subscribeToPush(a)).toBe(true);
    expect(subscribe).toHaveBeenCalledTimes(1);
    const opts = subscribe.mock.calls[0]![0] as { userVisibleOnly: boolean; applicationServerKey: Uint8Array };
    expect(opts.userVisibleOnly).toBe(true);
    expect(Array.from(opts.applicationServerKey)).toEqual(Array.from(bytes));
    expect(a.pushSubscribe).toHaveBeenCalledWith({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "pppppppppppp", auth: "aaaaaaaaaa" } });
  });

  it("langganan lama dengan kunci sama dipakai ulang; kunci berbeda (server dev dimulai ulang) diganti", async () => {
    stubBrowser();
    permission = "granted";
    existing = mkSub(bytes);
    await subscribeToPush(api());
    expect(subscribe).not.toHaveBeenCalled();
    const old = mkSub(new Uint8Array(65).fill(7));
    existing = old;
    await subscribeToPush(api());
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(subscribe).toHaveBeenCalledTimes(1);
  });
});
