import { Hono, type Context } from "hono";
import type { SqlRunner } from "./db/sql";
import { linkDevice } from "./provisioning";
import type { PushSender, SendResult } from "./modules/notify";
import { hashPin, randomSalt, type PushSubscribeRequest } from "@laci/shared";
import { hashPinSecret } from "./lib/pinSecret";

/** Alamat soket loopback (IPv4 127.x, IPv6 ::1, atau IPv4 yang dipetakan ke IPv6). */
export function isLoopback(addr: string | undefined): boolean {
  if (!addr) return false;
  const a = addr.startsWith("::ffff:") ? addr.slice(7) : addr;
  return a === "::1" || /^127\.\d+\.\d+\.\d+$/.test(a);
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Hostname dari header Host tanpa port. */
export function hostName(host: string | undefined): string {
  if (!host) return "";
  const h = host.toLowerCase();
  return h.startsWith("[") ? h.slice(0, h.indexOf("]") + 1) : h.split(":")[0]!;
}

/** Pengirim palsu untuk uji dan pengembangan: mencatat kiriman, tidak menghubungi layanan push. */
export class FakePushSender implements PushSender {
  readonly sent: { endpoint: string; payload: string }[] = [];
  async send(sub: PushSubscribeRequest, payload: string): Promise<SendResult> {
    this.sent.push({ endpoint: sub.endpoint, payload });
    return { ok: true };
  }
}

export interface Seeded {
  tenantId: string;
  outletId: string;
  registerId: string;
}

/**
 * Rute pengembangan /__dev/*. HANYA dipasang oleh server dev-mem, tidak pernah oleh createApp (server produksi). Dijaga berlapis:
 * menolak bila NODE_ENV=production; hanya menerima soket dari loopback (bukan header, yang bisa dipalsukan); hanya menerima header
 * Host localhost (menahan DNS rebinding dari halaman web); menolak permintaan yang lewat proksi (X-Forwarded-For/Forwarded).
 */
export function createDevRoutes(db: SqlRunner, seed: Seeded, opts: { remoteAddress?: (c: Context) => string | undefined; fakePush?: FakePushSender } = {}) {
  if (process.env.NODE_ENV === "production") throw new Error("Rute /__dev tidak boleh aktif di produksi.");
  const remote = opts.remoteAddress ?? ((c) => (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress);
  const dev = new Hono();
  dev.use("/__dev/*", async (c, next) => {
    if (!isLoopback(remote(c)) || !LOCAL_HOSTS.has(hostName(c.req.header("host"))) || c.req.header("x-forwarded-for") || c.req.header("forwarded")) return c.json({ error: "forbidden" }, 403);
    await next();
  });
  // Buat tautan aktivasi baru. Perangkat laci lama dicabut dulu agar batas paket tidak menghalangi uji berulang.
  dev.post("/__dev/link", async (c) => {
    const kind = (c.req.query("kind") ?? "register") as "register" | "owner";
    if (kind === "register") await db.query("UPDATE devices SET revoked_at = now() WHERE kind = 'register' AND revoked_at IS NULL");
    const l = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind, registerId: kind === "register" ? seed.registerId : undefined, name: kind === "register" ? "Tablet kasir" : "HP pemilik" });
    return c.json({ token: l.token, deviceId: l.deviceId });
  });
  // Kosongkan data fakta (penjualan, shift, kas, void, audit) agar tiap uji e2e mulai dari server bersih; katalog dan pengguna tetap.
  dev.post("/__dev/reset", async (c) => {
    // Hanya server dev-mem: pemicu hanya-tambah pada audit_log dinonaktifkan sesaat agar data uji dapat dikosongkan.
    await db.query("ALTER TABLE audit_log DISABLE TRIGGER audit_no_truncate");
    await db.query("TRUNCATE audit_log, applied_mutations, void_requests, payments, transaction_item_modifiers, transaction_items, transactions, cash_movements, shifts");
    await db.query("ALTER TABLE audit_log ENABLE TRIGGER audit_no_truncate");
    await db.query("DELETE FROM tenant_settings"); // pengaturan gerai kembali ke bawaan
    // Pemulihan PIN: kode dan kunci dihapus, PIN pemilik contoh dikembalikan ke 9999 (uji pemulihan mengubahnya).
    await db.query("DELETE FROM owner_recovery_codes");
    await db.query("DELETE FROM recovery_lockouts");
    const salt = randomSalt();
    await db.query("UPDATE users SET pin_salt = $1, pin_hash = $2, pin_secret = $3, pin_failed_count = 0, locked_until = NULL WHERE role = 'owner'", [salt, await hashPin("9999", salt), await hashPinSecret("9999")]);
    await db.query("DELETE FROM auth_tokens");
    return c.json({ ok: true });
  });
  // Majukan kunci pemulihan PIN ke masa lalu (uji e2e kunci 15 menit tanpa menunggu).
  dev.post("/__dev/recovery-unlock", async (c) => {
    await db.query("UPDATE recovery_lockouts SET locked_until = now() - interval '1 second', failed_count = 0");
    return c.json({ ok: true });
  });
  // Buka kunci PIN semua pengguna (uji e2e penguncian PIN di server tidak boleh mengunci uji lain).
  dev.post("/__dev/unlock", async (c) => {
    await db.query("UPDATE users SET locked_until = NULL, pin_failed_count = 0");
    return c.json({ ok: true });
  });
  dev.get("/__dev/push-log", (c) => c.json({ sent: opts.fakePush?.sent.map((s) => ({ endpoint: s.endpoint, ...JSON.parse(s.payload) })) ?? null }));
  dev.post("/__dev/push-log/clear", (c) => {
    if (opts.fakePush) opts.fakePush.sent.length = 0;
    return c.json({ ok: true });
  });
  dev.get("/__dev/stats", async (c) => {
    const n = async (t: string) => Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`)).rows[0]!.n);
    return c.json({ transactions: await n("transactions"), shifts: await n("shifts"), audit: await n("audit_log"), payments: await n("payments"), closedShifts: Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM shifts WHERE closed_at IS NOT NULL")).rows[0]!.n), lastClosed: (await db.query<{ expected_cash: string; counted_cash: string }>("SELECT expected_cash, counted_cash FROM shifts WHERE closed_at IS NOT NULL ORDER BY closed_at DESC LIMIT 1")).rows[0] ?? null, lastPayments: (await db.query<{ method: string; reference: string | null; provider_ref: string | null; confirmed_by_name: string | null }>("SELECT p.method, p.reference, p.provider_ref, p.confirmed_by_name FROM payments p JOIN transactions t ON t.id = p.transaction_id ORDER BY t.client_created_at DESC, t.receipt_no DESC LIMIT 5")).rows });
  });
  return dev;
}
