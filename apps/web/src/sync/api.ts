import { activateResponseSchema, snapshotSchema, type ActivateResponse, type Snapshot } from "@laci/shared";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`API ${status}: ${code}`);
  }
}

export interface Api {
  activate(token: string): Promise<ActivateResponse>;
  /** `token` dipakai saat aktivasi, sebelum token perangkat tersimpan. */
  snapshot(token?: string): Promise<Snapshot>;
}

export function createApi(opts: { baseUrl?: string; getToken: () => Promise<string | undefined>; fetchImpl?: typeof fetch }): Api {
  const f = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const base = opts.baseUrl ?? "";
  async function call(path: string, init: RequestInit = {}, tokenOverride?: string): Promise<unknown> {
    const token = tokenOverride ?? (await opts.getToken());
    const res = await f(base + path, { ...init, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, String((body as { error?: string }).error ?? "error"));
    return body;
  }
  return {
    activate: async (token) => activateResponseSchema.parse(await call("/devices/activate", { method: "POST", body: JSON.stringify({ token }) })),
    snapshot: async (token) => snapshotSchema.parse(await call("/sync/snapshot", {}, token)),
  };
}
