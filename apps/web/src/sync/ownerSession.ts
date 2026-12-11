/**
 * Bukti PIN pemilik/manajer dari server. Hanya di memori (tidak pernah ditulis ke penyimpanan perangkat): tutup tab
 * atau muat ulang berarti masuk lagi dengan PIN. Server memperpanjang masa berlaku tiap token dipakai.
 */
let token: string | undefined;
const expiredListeners = new Set<() => void>();

export const getOwnerAuth = () => token;
export const setOwnerAuth = (t: string) => void (token = t);
export const clearOwnerAuth = () => void (token = undefined);

/** Dipanggil saat server menolak token (kedaluwarsa, dicabut, atau pengguna dinonaktifkan). */
export function expireOwnerAuth() {
  if (!token) return;
  token = undefined;
  expiredListeners.forEach((l) => l());
}
export function onOwnerAuthExpired(l: () => void) {
  expiredListeners.add(l);
  return () => void expiredListeners.delete(l);
}
