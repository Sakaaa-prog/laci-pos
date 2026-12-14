import type { ActivateResponse } from "@laci/shared";
import type { LaciDB } from "../db/schema";
import { applySnapshot } from "../db/snapshot";
import { ApiError, createApi, type Api } from "./api";
import { expireOwnerAuth, getOwnerAuth } from "./ownerSession";

export interface DeviceInfo {
  token: string;
  id: string;
  kind: "register" | "owner";
  name: string;
}

export async function getDevice(db: LaciDB): Promise<DeviceInfo | undefined> {
  return (await db.meta.get("device"))?.value as DeviceInfo | undefined;
}

export function apiFor(db: LaciDB, fetchImpl?: typeof fetch): Api {
  return createApi({ getToken: async () => (await getDevice(db))?.token, getAuth: getOwnerAuth, onSessionExpired: expireOwnerAuth, fetchImpl, baseUrl: import.meta.env?.VITE_API_URL ?? "" });
}

export type ActivationOutcome = { status: "none" } | { status: "ok" } | { status: "failed" };

/**
 * Tautan aktivasi `/aktivasi?t=<token>` ditukar dengan token perangkat lalu snapshot ditarik.
 * Tanpa layar baru: berhasil atau gagal, alamat diganti ke `/` (layar masuk). Kegagalan hanya dicatat di konsol.
 */
export async function handleActivationUrl(db: LaciDB, api: Api, loc: Pick<Location, "pathname" | "search">, history: Pick<History, "replaceState">): Promise<ActivationOutcome> {
  if (loc.pathname !== "/aktivasi") return { status: "none" };
  const token = new URLSearchParams(loc.search).get("t");
  history.replaceState(null, "", "/"); // token tidak boleh tertinggal di riwayat peramban
  if (!token) return { status: "failed" };
  try {
    const r: ActivateResponse = await api.activate(token);
    await db.meta.put({ key: "device", value: { token: r.deviceToken, id: r.device.id, kind: r.device.kind, name: r.device.name } satisfies DeviceInfo });
    await applySnapshot(db, await api.snapshot(r.deviceToken));
    return { status: "ok" };
  } catch (e) {
    console.error("Aktivasi perangkat gagal", e);
    return { status: "failed" };
  }
}

/** Segarkan master data bila perangkat aktif dan online. Token ditolak (dicabut) ditandai di meta. */
export async function refreshSnapshot(db: LaciDB, api: Api): Promise<"updated" | "skipped" | "revoked" | "error"> {
  if (!(await getDevice(db))) return "skipped";
  try {
    const snap = await api.snapshot();
    await applySnapshot(db, snap);
    warmPhotos([...snap.products, { photoUrl: snap.settings?.qrisUrl ?? null }]);
    return "updated";
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      await db.meta.put({ key: "revoked", value: true });
      return "revoked";
    }
    return "error";
  }
}

/** Unduh foto menu dan gambar QRIS di latar belakang (lewat service worker) agar tampil di layar Jual saat offline. Kegagalan diabaikan. */
function warmPhotos(products: { photoUrl: string | null }[]) {
  if (typeof fetch !== "function") return;
  const base = import.meta.env?.VITE_API_URL ?? "";
  for (const p of products) if (p.photoUrl) void fetch(base + p.photoUrl).catch(() => undefined);
}
