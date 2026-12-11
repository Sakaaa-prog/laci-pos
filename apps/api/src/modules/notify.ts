import { generateVAPIDKeys, sendNotification } from "web-push";
import { VOID_PUSH_TITLE, voidPushBody, type PushSubscribeRequest } from "@laci/shared";
import { withTenant, type SqlRunner } from "../db/sql";
import { createLimiter } from "../lib/rateLimit";
import type { DeviceContext } from "./devices";
import type { AuthUser } from "./auth";

/** Hasil satu pengiriman: `gone` berarti langganan sudah tidak berlaku (404/410) dan harus dihapus. */
export type SendResult = { ok: true } | { ok: false; gone: boolean };
export interface PushSender {
  send(sub: PushSubscribeRequest, payload: string, opts: { topic: string; ttlSec: number }): Promise<SendResult>;
}

/**
 * Hanya alamat milik layanan push peramban besar yang diterima, agar server tidak dapat dipaksa mengirim ke alamat sembarang
 * (SSRF) lewat langganan yang dikarang. Wajib HTTPS, tanpa IP, tanpa port aneh, tanpa kredensial.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /^updates-autopush\.(stage\.)?mozaws\.net$/];
export function isAllowedPushEndpoint(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  return PUSH_HOSTS.some((re) => re.test(u.hostname));
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  /** `mailto:` atau URL HTTPS yang dapat dihubungi layanan push (bukan data pribadi pengguna). */
  subject: string;
}

/** Pengirim sungguhan lewat protokol Web Push (VAPID + enkripsi aes128gcm). */
export function createWebPushSender(v: VapidConfig): PushSender {
  return {
    async send(sub, payload, opts) {
      try {
        await sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, {
          vapidDetails: { subject: v.subject, publicKey: v.publicKey, privateKey: v.privateKey },
          TTL: opts.ttlSec,
          topic: opts.topic,
          urgency: "high",
          timeout: 8000,
        });
        return { ok: true };
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        return { ok: false, gone: code === 404 || code === 410 };
      }
    },
  };
}

export function generateVapid(subject = "mailto:admin@laci.invalid"): VapidConfig {
  const k = generateVAPIDKeys();
  return { ...k, subject };
}

export class PushError extends Error {
  constructor(
    readonly status: 400,
    readonly code: string,
  ) {
    super(code);
  }
}

/** Simpan langganan milik pengguna yang membuktikan PIN di perangkat ini; menggantikan langganan lama perangkat+pengguna yang sama. */
export async function saveSubscription(db: SqlRunner, ctx: DeviceContext, user: AuthUser, sub: PushSubscribeRequest): Promise<void> {
  if (ctx.kind !== "owner") throw new PushError(400, "owner_device_only");
  if (!isAllowedPushEndpoint(sub.endpoint)) throw new PushError(400, "endpoint_not_allowed");
  await withTenant(db, ctx.tenantId, async (tx) => {
    await tx.query("DELETE FROM push_subscriptions WHERE (device_id = $1 AND user_id = $2) OR endpoint = $3", [ctx.deviceId, user.id, sub.endpoint]);
    await tx.query("INSERT INTO push_subscriptions (tenant_id, device_id, user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4,$5,$6)", [ctx.tenantId, ctx.deviceId, user.id, sub.endpoint, sub.keys.p256dh, sub.keys.auth]);
  });
}

export async function removeSubscription(db: SqlRunner, ctx: DeviceContext, user: AuthUser): Promise<void> {
  await withTenant(db, ctx.tenantId, (tx) => tx.query("DELETE FROM push_subscriptions WHERE device_id = $1 AND user_id = $2", [ctx.deviceId, user.id]));
}

export interface Notifier {
  /** Dipanggil SETELAH transaksi permintaan void dikomit. Tidak pernah melempar; kegagalan pengiriman tidak memengaruhi void. */
  voidRequested(tenantId: string, requestId: string): Promise<void>;
}

/**
 * Notifikasi void baru ke pemilik dan manajer aktif di tenant itu. Isi dibuat server dari data yang sudah tersimpan (bukan dari
 * klien) dan sengaja minim: nama gerai dan jumlah menunggu. Pesan digabung per gerai (`topic`) dan dibatasi satu kiriman per
 * gerai per jendela waktu, sehingga kasir tidak dapat membanjiri HP pemilik. Notifikasi tidak membawa aksi: menyetujui tetap
 * butuh PIN lewat /auth/pin dan /void/decide.
 */
export function createNotifier(db: SqlRunner, sender: PushSender, opts: { windowMs?: number; log?: (e: Record<string, unknown>) => void } = {}): Notifier {
  const limiter = createLimiter(1, opts.windowMs ?? 10_000);
  const log = opts.log ?? ((e) => console.warn(JSON.stringify(e)));
  return {
    async voidRequested(tenantId, requestId) {
      try {
        const info = await withTenant(db, tenantId, async (tx) => {
          const row = (
            await tx.query<{ outlet_id: string; outlet: string; pending: string }>(
              `SELECT o.id AS outlet_id, o.name AS outlet,
                      (SELECT count(*) FROM void_requests v2 JOIN transactions t2 ON t2.id = v2.transaction_id WHERE t2.outlet_id = o.id AND v2.status = 'pending') AS pending
                 FROM void_requests v JOIN transactions t ON t.id = v.transaction_id JOIN outlets o ON o.id = t.outlet_id WHERE v.id = $1 AND v.status = 'pending'`,
              [requestId],
            )
          ).rows[0];
          if (!row) return null;
          const subs = (
            await tx.query<{ id: string; endpoint: string; p256dh: string; auth: string }>(
              `SELECT s.id, s.endpoint, s.p256dh, s.auth FROM push_subscriptions s JOIN users u ON u.id = s.user_id JOIN devices d ON d.id = s.device_id
                WHERE u.active AND u.role IN ('owner', 'manager') AND d.revoked_at IS NULL`,
            )
          ).rows;
          return { row, subs };
        });
        if (!info || !info.subs.length) return;
        if (!limiter.hit(`${tenantId}:${info.row.outlet_id}`).ok) return; // anti-banjir: halaman HP pemilik tetap memuat semua void
        const payload = JSON.stringify({ title: VOID_PUSH_TITLE, body: voidPushBody(info.row.outlet, Number(info.row.pending)), tag: `void-${info.row.outlet_id}`, url: "/" });
        const gone: string[] = [];
        await Promise.all(
          info.subs.map(async (s) => {
            const r = await sender.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { topic: tag(info.row.outlet_id), ttlSec: 3600 });
            if (!r.ok && r.gone) gone.push(s.id);
          }),
        );
        if (gone.length) await withTenant(db, tenantId, (tx) => tx.query("DELETE FROM push_subscriptions WHERE id = ANY($1::uuid[])", [gone]));
      } catch (e) {
        log({ evt: "push.notify.error", message: e instanceof Error ? e.message : String(e) });
      }
    },
  };
}

/** Topic Web Push: maksimal 32 karakter URL-safe; pesan dengan topic sama menggantikan yang belum terkirim. */
const tag = (outletId: string) => outletId.replace(/-/g, "").slice(0, 32);
