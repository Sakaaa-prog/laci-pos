import { activateResponseSchema, pullResponseSchema, menuListSchema, menuSaveResponseSchema, monthlyReportSchema, ownerReportSchema, pushResultSchema, qrisChargeSchema, snapshotSchema, type ActivateResponse, type MenuInput, type PullResponse, type MenuList, type MenuSaveResponse, type MonthlyReport, type MutationEnvelope, type OwnerReport, type PushResult, type QrisCharge, type Snapshot } from "@laci/shared";

import { setOnline } from "./connectivity";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** Pesan dari server (mis. batas paket), bila ada. */
    readonly detail?: string,
  ) {
    super(`API ${status}: ${code}`);
  }
}

export interface Api {
  activate(token: string): Promise<ActivateResponse>;
  /** `token` dipakai saat aktivasi, sebelum token perangkat tersimpan. */
  snapshot(token?: string): Promise<Snapshot>;
  push(mutations: MutationEnvelope[]): Promise<PushResult[]>;
  createQris(amount: number): Promise<QrisCharge>;
  ownerReport(): Promise<OwnerReport>;
  monthlyReport(): Promise<MonthlyReport>;
  /** Perubahan fakta gerai sejak `since` (ms jam server); hanya perangkat laci. */
  pull(since: number): Promise<PullResponse>;
  /** Daftar kelola menu (hanya pemilik; `actorId` = pengguna yang sedang masuk). */
  menuList(actorId: string): Promise<MenuList>;
  /** Simpan menu (tambah atau ubah) beserta foto baru bila ada. Hanya online. */
  menuSave(input: MenuInput, photo: File | null): Promise<MenuSaveResponse>;
}

export function createApi(opts: { baseUrl?: string; getToken: () => Promise<string | undefined>; fetchImpl?: typeof fetch }): Api {
  const f = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const base = opts.baseUrl ?? "";
  async function call(path: string, init: RequestInit = {}, tokenOverride?: string): Promise<unknown> {
    const token = tokenOverride ?? (await opts.getToken());
    let res: Response;
    try {
      res = await f(base + path, { ...init, headers: { ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers } });
    } catch (e) {
      setOnline(false);
      throw e;
    }
    setOnline(true);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, String((body as { error?: string }).error ?? "error"), (body as { message?: string }).message);
    return body;
  }
  return {
    activate: async (token) => activateResponseSchema.parse(await call("/devices/activate", { method: "POST", body: JSON.stringify({ token }) })),
    createQris: async (amount) => qrisChargeSchema.parse(await call("/payments/qris", { method: "POST", body: JSON.stringify({ amount }) })),
    menuList: async (actorId) => menuListSchema.parse(await call("/menu", { headers: { "X-Laci-User": actorId } })),
    menuSave: async (input, photo) => {
      const form = new FormData();
      form.set("data", JSON.stringify(input));
      if (photo) form.set("photo", photo, photo.name);
      return menuSaveResponseSchema.parse(await call("/menu", { method: "POST", body: form }));
    },
    pull: async (since) => pullResponseSchema.parse(await call(`/sync/pull?since=${Math.floor(since)}`)),
    monthlyReport: async () => monthlyReportSchema.parse(await call("/reports/monthly")),
    ownerReport: async () => ownerReportSchema.parse(await call("/reports/owner")),
    push: async (mutations) => pushResultSchema.parse(await call("/sync/push", { method: "POST", body: JSON.stringify({ mutations }) })).results,
    snapshot: async (token) => snapshotSchema.parse(await call("/sync/snapshot", {}, token)),
  };
}
