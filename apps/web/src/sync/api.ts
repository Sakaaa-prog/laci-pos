import { AUTH_HEADER, recoveryCreateResponseSchema, recoveryStatusSchema, type RecoveryCreateResponse, type RecoveryStatus, settingsSaveResponseSchema, type SettingsInput, type SettingsSaveResponse, pushKeyResponseSchema, type PushSubscribeRequest, activateResponseSchema, pinLoginResponseSchema, voidDecideResponseSchema, type PinLoginResponse, type VoidDecideRequest, type VoidDecideResponse, pullResponseSchema, menuListSchema, menuSaveResponseSchema, menuDeleteResponseSchema, type MenuDeleteResponse, userSaveResponseSchema, type UserSaveRequest, type UserSaveResponse, monthlyReportSchema, ownerReportSchema, pushResultSchema, snapshotSchema, type ActivateResponse, type MenuInput, type PullResponse, type MenuList, type MenuSaveResponse, type MonthlyReport, type MutationEnvelope, type OwnerReport, type PushResult, type Snapshot } from "@laci/shared";

import { setOnline } from "./connectivity";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** Pesan dari server, bila ada. */
    readonly detail?: string,
    /** Sisa waktu kunci PIN dari server (detik), bila ada. */
    readonly retryAfterSec?: number,
    /** Sisa percobaan PIN sebelum terkunci (dari server pada 401 bad_pin). */
    readonly triesLeft?: number,
  ) {
    super(`API ${status}: ${code}`);
  }
}

export interface Api {
  activate(token: string): Promise<ActivateResponse>;
  /** `token` dipakai saat aktivasi, sebelum token perangkat tersimpan. */
  snapshot(token?: string): Promise<Snapshot>;
  push(mutations: MutationEnvelope[]): Promise<PushResult[]>;
  ownerReport(): Promise<OwnerReport>;
  monthlyReport(): Promise<MonthlyReport>;
  /** Perubahan fakta gerai sejak `since` (ms jam server); hanya perangkat laci. */
  pull(since: number): Promise<PullResponse>;
  /** Verifikasi PIN pemilik/manajer di server; hasilnya token bukti (hanya online). */
  pinLogin(userId: string, pin: string): Promise<PinLoginResponse>;
  /** Cabut token bukti di server saat keluar (upaya terbaik). */
  authLogout(): Promise<void>;
  /** Keputusan void oleh pemilik/manajer; hanya online dan wajib membawa bukti PIN. */
  voidDecide(input: VoidDecideRequest): Promise<VoidDecideResponse>;
  /** Kunci publik VAPID untuk langganan push (hanya HP pemilik dengan bukti PIN). */
  pushKey(): Promise<string>;
  pushSubscribe(sub: PushSubscribeRequest): Promise<void>;
  pushUnsubscribe(): Promise<void>;
  /** Daftar kelola menu (hanya pemilik; wajib bukti PIN). */
  menuList(): Promise<MenuList>;
  userCreate(input: UserSaveRequest): Promise<UserSaveResponse>;
  userUpdate(id: string, input: UserSaveRequest): Promise<UserSaveResponse>;
  userUnlock(id: string): Promise<UserSaveResponse>;
  /** Status kode pemulihan PIN pemilik (hanya pemilik, wajib bukti PIN). */
  recoveryStatus(): Promise<RecoveryStatus>;
  /** Buat kode pemulihan baru; kode dikembalikan sekali ini saja (hanya pemilik, online). */
  recoveryCreate(): Promise<RecoveryCreateResponse>;
  /** Pulihkan PIN pemilik dengan kode (tanpa login, lewat perangkat gerai; hanya online). */
  recover(code: string, pin: string, pin2: string): Promise<void>;
  /** Simpan pengaturan gerai (hanya pemilik, online) beserta gambar QRIS baru bila ada. */
  settingsSave(input: SettingsInput, qris: File | null): Promise<SettingsSaveResponse>;
  /** Simpan menu (tambah atau ubah) beserta foto baru bila ada. Hanya online. */
  menuSave(input: MenuInput, photo: File | null): Promise<MenuSaveResponse>;
  menuDelete(id: string, auditId: string): Promise<MenuDeleteResponse>;
}

export function createApi(opts: { baseUrl?: string; getToken: () => Promise<string | undefined>; getAuth?: () => string | undefined; onSessionExpired?: () => void; fetchImpl?: typeof fetch }): Api {
  const f = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const base = opts.baseUrl ?? "";
  async function call(path: string, init: RequestInit = {}, tokenOverride?: string): Promise<unknown> {
    const token = tokenOverride ?? (await opts.getToken());
    let res: Response;
    try {
      res = await f(base + path, { ...init, headers: { ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.getAuth?.() ? { [AUTH_HEADER]: opts.getAuth!() as string } : {}), ...init.headers } });
    } catch (e) {
      setOnline(false);
      throw e;
    }
    setOnline(true);
    const body = await res.json().catch(() => ({}));
    if (res.status === 401 && (body as { error?: string }).error === "session_expired") opts.onSessionExpired?.();
    if (!res.ok) throw new ApiError(res.status, String((body as { error?: string }).error ?? "error"), (body as { message?: string }).message, (body as { retryAfterSec?: number }).retryAfterSec, (body as { triesLeft?: number }).triesLeft);
    return body;
  }
  return {
    activate: async (token) => activateResponseSchema.parse(await call("/devices/activate", { method: "POST", body: JSON.stringify({ token }) })),
    pinLogin: async (userId, pin) => pinLoginResponseSchema.parse(await call("/auth/pin", { method: "POST", body: JSON.stringify({ userId, pin }) })),
    authLogout: async () => void (await call("/auth/logout", { method: "POST", body: "{}" })),
    voidDecide: async (input) => voidDecideResponseSchema.parse(await call("/void/decide", { method: "POST", body: JSON.stringify(input) })),
    pushKey: async () => pushKeyResponseSchema.parse(await call("/push/key")).publicKey,
    pushSubscribe: async (sub) => void (await call("/push/subscribe", { method: "POST", body: JSON.stringify(sub) })),
    pushUnsubscribe: async () => void (await call("/push/subscribe", { method: "DELETE" })),
    userCreate: async (input) => userSaveResponseSchema.parse(await call("/users", { method: "POST", body: JSON.stringify(input) })),
    userUpdate: async (id, input) => userSaveResponseSchema.parse(await call(`/users/${id}`, { method: "PUT", body: JSON.stringify(input) })),
    userUnlock: async (id) => userSaveResponseSchema.parse(await call(`/users/${id}/unlock`, { method: "POST", body: "{}" })),
    recoveryStatus: async () => recoveryStatusSchema.parse(await call("/recovery")),
    recoveryCreate: async () => recoveryCreateResponseSchema.parse(await call("/recovery/code", { method: "POST", body: "{}" })),
    recover: async (code, pin, pin2) => void (await call("/recovery/recover", { method: "POST", body: JSON.stringify({ code, pin, pin2 }) })),
    settingsSave: async (input, qris) => {
      const form = new FormData();
      form.set("data", JSON.stringify(input));
      if (qris) form.set("qris", qris, qris.name);
      return settingsSaveResponseSchema.parse(await call("/settings", { method: "PUT", body: form }));
    },
    menuList: async () => menuListSchema.parse(await call("/menu")),
    menuSave: async (input, photo) => {
      const form = new FormData();
      form.set("data", JSON.stringify(input));
      if (photo) form.set("photo", photo, photo.name);
      return menuSaveResponseSchema.parse(await call("/menu", { method: "POST", body: form }));
    },
    menuDelete: async (id, auditId) => menuDeleteResponseSchema.parse(await call(`/menu/${id}`, { method: "DELETE", body: JSON.stringify({ auditId }) })),
    pull: async (since) => pullResponseSchema.parse(await call(`/sync/pull?since=${Math.floor(since)}`)),
    monthlyReport: async () => monthlyReportSchema.parse(await call("/reports/monthly")),
    ownerReport: async () => ownerReportSchema.parse(await call("/reports/owner")),
    push: async (mutations) => pushResultSchema.parse(await call("/sync/push", { method: "POST", body: JSON.stringify({ mutations }) })).results,
    snapshot: async (token) => snapshotSchema.parse(await call("/sync/snapshot", {}, token)),
  };
}
