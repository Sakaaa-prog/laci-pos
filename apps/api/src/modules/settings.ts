import { randomUUID } from "node:crypto";
import { QRIS_MAX_BYTES, SETTINGS_ERRORS, emptySettings, settingsChanges, settingsInputSchema, settingsSaveResponseSchema, storeSettingsSchema, trimSettings, validateSettings, type SettingsErrorCode, type SettingsSaveResponse, type StoreSettings } from "@laci/shared";
import { withTenant, type SqlRunner } from "../db/sql";
import type { ObjectStorage } from "../storage/objectStorage";
import type { AuthUser } from "./auth";
import type { DeviceContext } from "./devices";
import { sniffImage } from "./menu";

/** Galat yang dipetakan ke status HTTP oleh rute; `message` memakai teks desain. */
export class SettingsError extends Error {
  constructor(
    readonly status: 400 | 403 | 413 | 415,
    readonly code: SettingsErrorCode | "invalid" | "forbidden",
  ) {
    super(code in SETTINGS_ERRORS ? SETTINGS_ERRORS[code as SettingsErrorCode] : code);
  }
}

type Row = Record<string, unknown>;
const mediaUrl = (key: unknown) => (key ? `/media/${String(key)}` : null);

function toSettings(r: Row | undefined, fallbackName: string): StoreSettings {
  if (!r) return emptySettings(fallbackName);
  return storeSettingsSchema.parse({
    shopName: r.shop_name, address: r.address, phone: r.phone, footer: r.footer, paperWidth: Number(r.paper_width),
    bank: r.bank, accountNo: r.account_no, accountName: r.account_name, qrisUrl: mediaUrl(r.qris_key),
  });
}

/** Pengaturan gerai dalam transaksi tenant; tanpa baris dipakai bawaan (nama gerai dari tenants.name). */
export async function readSettings(tx: SqlRunner): Promise<StoreSettings> {
  const row = (await tx.query<Row>("SELECT * FROM tenant_settings")).rows[0];
  if (row) return toSettings(row, "");
  const t = (await tx.query<{ name: string }>("SELECT name FROM tenants")).rows[0];
  return emptySettings(t?.name ?? "");
}

export const getSettings = (db: SqlRunner, ctx: DeviceContext) => withTenant(db, ctx.tenantId, readSettings);

export interface QrisUpload {
  bytes: Uint8Array;
}

/**
 * Simpan pengaturan (hanya pemilik): validasi persis desain, gambar QRIS (jenis dari byte awal, maksimal 2 MB), dan satu baris
 * audit "Pengaturan gerai diubah: ..." dalam satu transaksi. Nomor rekening di audit dimasker; isi QRIS tidak dicatat.
 */
export async function saveSettings(db: SqlRunner, storage: ObjectStorage, ctx: DeviceContext, actor: AuthUser, raw: unknown, qris: QrisUpload | null): Promise<SettingsSaveResponse> {
  if (actor.role !== "owner") throw new SettingsError(403, "forbidden");
  const parsed = settingsInputSchema.safeParse(raw);
  if (!parsed.success) throw new SettingsError(400, "invalid");
  const input = { ...parsed.data, ...trimSettings(parsed.data) };
  const bad = validateSettings(input);
  if (bad) throw new SettingsError(400, bad);
  let image: ReturnType<typeof sniffImage> = null;
  if (qris) {
    if (qris.bytes.length > QRIS_MAX_BYTES) throw new SettingsError(413, "qris_size");
    image = sniffImage(qris.bytes);
    if (!image) throw new SettingsError(415, "qris_type");
  }
  const newKey = qris && image ? `${ctx.tenantId}/${randomUUID()}.${image.ext}` : null;
  if (newKey && qris && image) await storage.put(newKey, qris.bytes, image.type);
  let oldKey: string | null = null;
  try {
    const result = await withTenant(db, ctx.tenantId, async (tx) => {
      const beforeRow = (await tx.query<Row>("SELECT * FROM tenant_settings FOR UPDATE")).rows[0];
      const before = beforeRow ? toSettings(beforeRow, "") : await readSettings(tx);
      const prevKey = beforeRow?.qris_key ? String(beforeRow.qris_key) : null;
      const qrisKey = newKey ?? (input.removeQris ? null : prevKey);
      if (prevKey && prevKey !== qrisKey) oldKey = prevKey;
      await tx.query(
        `INSERT INTO tenant_settings (tenant_id, shop_name, address, phone, footer, paper_width, bank, account_no, account_name, qris_key, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
         ON CONFLICT (tenant_id) DO UPDATE SET shop_name = EXCLUDED.shop_name, address = EXCLUDED.address, phone = EXCLUDED.phone, footer = EXCLUDED.footer, paper_width = EXCLUDED.paper_width,
           bank = EXCLUDED.bank, account_no = EXCLUDED.account_no, account_name = EXCLUDED.account_name, qris_key = EXCLUDED.qris_key, updated_at = now()`,
        [ctx.tenantId, input.shopName, input.address, input.phone, input.footer, input.paperWidth, input.bank, input.accountNo, input.accountName, qrisKey],
      );
      const changes = settingsChanges(before, input, newKey ? "set" : input.removeQris && prevKey ? "removed" : "same").join(", ");
      const meta = { changes };
      const at = Date.now();
      await tx.query("INSERT INTO audit_log (id, tenant_id, actor_id, actor_name, action, meta, at, device_id) VALUES ($1,$2,$3,$4,'settings_update',$5,to_timestamp($6 / 1000.0),$7) ON CONFLICT (id) DO NOTHING", [
        input.auditId, ctx.tenantId, actor.id, actor.name, JSON.stringify(meta), at, ctx.deviceId,
      ]);
      const after = toSettings((await tx.query<Row>("SELECT * FROM tenant_settings")).rows[0], "");
      return settingsSaveResponseSchema.parse({ settings: after, audit: { id: input.auditId, at, actorId: actor.id, actorName: actor.name, action: "settings_update", meta } });
    });
    if (oldKey) await storage.delete(oldKey).catch(() => undefined);
    return result;
  } catch (e) {
    if (newKey) await storage.delete(newKey).catch(() => undefined);
    throw e;
  }
}
