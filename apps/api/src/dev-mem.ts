/**
 * Server pengembangan tanpa Docker: PostgreSQL WASM (PGlite) dalam memori, dimigrasi dan diisi data contoh "Kedai Pelita".
 * Dipakai `pnpm dev:api:mem` dan uji e2e. Rute /__dev/* hanya ada di server ini, tidak di server produksi.
 */
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

const db = await createTestDb();
await migrate(db);
const seed = await seedKedaiPelita(db);

const dev = new Hono();
// Buat tautan aktivasi baru. Perangkat laci lama dicabut dulu agar batas paket tidak menghalangi uji berulang.
dev.post("/__dev/link", async (c) => {
  const kind = (c.req.query("kind") ?? "register") as "register" | "owner";
  if (kind === "register") await db.query("UPDATE devices SET revoked_at = now() WHERE kind = 'register' AND revoked_at IS NULL");
  const l = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind, registerId: kind === "register" ? seed.registerId : undefined, name: kind === "register" ? "Tablet kasir" : "HP pemilik" });
  return c.json({ token: l.token, deviceId: l.deviceId });
});
// Kosongkan data fakta (penjualan, shift, kas, void, audit) agar tiap uji e2e mulai dari server bersih; katalog dan pengguna tetap.
dev.post("/__dev/reset", async (c) => {
  await db.query("TRUNCATE audit_log, applied_mutations, void_requests, payments, transaction_item_modifiers, transaction_items, transactions, cash_movements, shifts");
  return c.json({ ok: true });
});
// Buka kunci PIN semua pengguna (uji e2e penguncian PIN di server tidak boleh mengunci uji lain).
dev.post("/__dev/unlock", async (c) => {
  await db.query("UPDATE users SET locked_until = NULL, pin_failed_count = 0");
  return c.json({ ok: true });
});
dev.get("/__dev/stats", async (c) => {
  const n = async (t: string) => Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`)).rows[0]!.n);
  return c.json({ transactions: await n("transactions"), shifts: await n("shifts"), audit: await n("audit_log"), payments: await n("payments"), closedShifts: Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM shifts WHERE closed_at IS NOT NULL")).rows[0]!.n), lastClosed: (await db.query<{ expected_cash: string; counted_cash: string }>("SELECT expected_cash, counted_cash FROM shifts WHERE closed_at IS NOT NULL ORDER BY closed_at DESC LIMIT 1")).rows[0] ?? null, lastPayments: (await db.query<{ method: string; reference: string | null; provider_ref: string | null }>("SELECT p.method, p.reference, p.provider_ref FROM payments p JOIN transactions t ON t.id = p.transaction_id ORDER BY t.client_created_at DESC, t.receipt_no DESC LIMIT 5")).rows });
});
dev.route("/", createApp({ db, limits: { activatePerMin: 100_000 } })); // e2e mengaktifkan perangkat berkali-kali

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: dev.fetch, port });
console.log(`API dev (memori) di http://localhost:${port}`);
