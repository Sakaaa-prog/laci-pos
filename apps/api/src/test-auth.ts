import type { createApp } from "./app";

/** Verifikasi PIN lewat API seperti klien sungguhan; mengembalikan token bukti atau balasan galat. */
export async function pinLogin(app: ReturnType<typeof createApp>, deviceToken: string, userId: string, pin: string) {
  const res = await app.request("/auth/pin", { method: "POST", headers: { Authorization: `Bearer ${deviceToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ userId, pin }) });
  return { status: res.status, body: (await res.json()) as { token?: string; expiresAt?: number; user?: { id: string; name: string; role: string }; error?: string } };
}

export async function userToken(app: ReturnType<typeof createApp>, deviceToken: string, userId: string, pin: string): Promise<string> {
  const r = await pinLogin(app, deviceToken, userId, pin);
  if (!r.body.token) throw new Error(`Login uji gagal: ${r.status} ${r.body.error}`);
  return r.body.token;
}

export const AUTH = "X-Laci-Auth";
