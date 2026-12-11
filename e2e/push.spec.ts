import { expect, test, type Page } from "@playwright/test";
import { activateDevice, API, login, seedVoids, waitForServiceWorker } from "./helpers";

test.use({ viewport: { width: 390, height: 844 } });

const log = async () => ((await (await fetch(`${API}/__dev/push-log`)).json()) as { sent: { endpoint: string; title: string; body: string; tag: string; url: string }[] }).sent;
const clearLog = () => fetch(`${API}/__dev/push-log/clear`, { method: "POST" });
const VOID = [{ items: [{ name: "Teh Tarik", price: 15000, qty: 1 }], reason: "Salah input" }];

/** Peramban uji tidak dapat berlangganan ke FCM; PushManager dan izin dipalsukan, sisanya (UI, API, server) nyata. */
async function fakePush(page: Page, initial: "default" | "denied" | "granted") {
  await page.addInitScript((perm) => {
    let current = perm;
    Object.defineProperty(Notification, "permission", { configurable: true, get: () => current });
    Notification.requestPermission = async () => ((current = "granted"), "granted");
    let sub: unknown = null;
    PushManager.prototype.getSubscription = async () => sub as PushSubscription | null;
    PushManager.prototype.subscribe = async (o?: PushSubscriptionOptionsInit) => {
      const ep = `https://fcm.googleapis.com/fcm/send/e2e-${Math.random().toString(36).slice(2)}`;
      sub = { options: { applicationServerKey: o?.applicationServerKey }, unsubscribe: async () => ((sub = null), true), toJSON: () => ({ endpoint: ep, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } }) };
      return sub as PushSubscription;
    };
  }, initial);
}

async function ownerLogin(page: Page) {
  await seedVoids([]);
  await clearLog();
  await activateDevice(page, "owner");
  await page.goto("/");
  await waitForServiceWorker(page);
  await login(page, "Hendra Wijaya", "9999");
  await expect(page.getByText("Ringkasan bisnis")).toBeVisible();
}

test("HP pemilik: aktifkan pemberitahuan, void baru memicu satu notifikasi minim; setelah keluar tidak ada lagi", async ({ page }) => {
  await fakePush(page, "default");
  await ownerLogin(page);
  await expect(page.getByText("Aktifkan pemberitahuan void")).toBeVisible();
  await page.getByRole("button", { name: "Aktifkan", exact: true }).click();
  await expect(page.getByText("Aktifkan pemberitahuan void")).toHaveCount(0);

  await seedVoids(VOID); // tablet kasir mengajukan void
  await expect.poll(async () => (await log()).length, { timeout: 10_000 }).toBe(1);
  const [n] = await log();
  expect(n).toMatchObject({ title: "Void baru menunggu persetujuan", body: "Kedai Pelita: 1 permintaan menunggu.", url: "/" });
  expect(n!.endpoint).toMatch(/^https:\/\/fcm\.googleapis\.com\/fcm\/send\/e2e-/);
  expect(JSON.stringify(n)).not.toMatch(/15\.?000|Teh Tarik|Salah input/); // tanpa nominal, item, atau alasan

  // keluar mencabut langganan di server: void berikutnya tidak memberi notifikasi
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page.getByText("Masuk ke Kedai Pelita")).toBeVisible();
  await page.waitForTimeout(500);
  await seedVoids(VOID);
  await page.waitForTimeout(800);
  expect((await log()).length).toBe(1);
});

test("HP pemilik: izin ditolak menampilkan teks petunjuk tanpa tombol dan tanpa notifikasi", async ({ page }) => {
  await fakePush(page, "denied");
  await ownerLogin(page);
  await expect(page.getByText("Pemberitahuan diblokir. Aktifkan lewat pengaturan situs di peramban.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Aktifkan", exact: true })).toHaveCount(0);
  await seedVoids(VOID);
  await page.waitForTimeout(800);
  expect((await log()).length).toBe(0);
});

test("HP pemilik: izin sudah diberikan, langganan didaftarkan senyap saat masuk", async ({ page }) => {
  await fakePush(page, "granted");
  await ownerLogin(page);
  await expect(page.getByText("Aktifkan pemberitahuan void")).toHaveCount(0);
  await expect(page.getByText("Pemberitahuan diblokir.")).toHaveCount(0);
  await page.waitForTimeout(500);
  await seedVoids(VOID);
  await expect.poll(async () => (await log()).length, { timeout: 10_000 }).toBe(1);
});

test("service worker menampilkan notifikasi minim tanpa aksi, dan payload rusak tidak membuat galat", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["notifications"], { origin: baseURL! });
  await activateDevice(page, "owner");
  await page.goto("/");
  await waitForServiceWorker(page);
  const cdp = await context.newCDPSession(page);
  const regId = new Promise<string>((resolve) => {
    cdp.on("ServiceWorker.workerRegistrationUpdated", (e: { registrations: { registrationId: string; scopeURL: string }[] }) => {
      const r = e.registrations.find((x) => x.scopeURL.startsWith(baseURL!));
      if (r) resolve(r.registrationId);
    });
  });
  await cdp.send("ServiceWorker.enable");
  const registrationId = await regId;
  const deliver = (data: string) => cdp.send("ServiceWorker.deliverPushMessage", { origin: new URL(baseURL!).origin, registrationId, data });
  await deliver(JSON.stringify({ title: "Void baru menunggu persetujuan", body: "Kedai Pelita: 2 permintaan menunggu.", tag: "void-x", url: "https://evil.example.com/", actions: [{ action: "approve", title: "Setujui" }] }));
  const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, actions: (n as Notification & { actions: unknown[] }).actions.length, url: (n.data as { url: string }).url })));
  await expect.poll(shown).toEqual([{ title: "Void baru menunggu persetujuan", body: "Kedai Pelita: 2 permintaan menunggu.", tag: "void-x", actions: 0, url: "/" }]); // aksi dan tujuan dari payload diabaikan
  await deliver("bukan json");
  await expect.poll(async () => (await shown()).some((n) => n.title === "Laci")).toBe(true); // payload rusak: tetap aman
});
