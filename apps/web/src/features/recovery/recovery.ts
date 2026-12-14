import { RECOVERY_TEXT } from "@laci/shared";
import { ApiError, type Api } from "../../sync/api";
import { getOnline } from "../../sync/connectivity";

export type RecoverOutcome = { kind: "ok" } | { kind: "error"; text: string } | { kind: "locked"; until: number };

/**
 * Kirim pemulihan ke server. Urutan pesan mengikuti desain: offline, kode belum dibuat, kode tidak sesuai (dengan sisa percobaan), lalu galat PIN.
 * Pemeriksaan kode dan penghitungan percobaan sepenuhnya di server (per tenant, 5 salah mengunci 15 menit).
 */
export async function submitRecovery(api: Api, code: string, pin: string, pin2: string, now = Date.now()): Promise<RecoverOutcome> {
  if (!getOnline()) return { kind: "error", text: RECOVERY_TEXT.offline };
  try {
    await api.recover(code, pin, pin2);
    return { kind: "ok" };
  } catch (e) {
    if (!(e instanceof ApiError)) return { kind: "error", text: RECOVERY_TEXT.offline };
    switch (e.code) {
      case "locked":
        return { kind: "locked", until: now + (e.retryAfterSec ?? 900) * 1000 };
      case "no_code":
        return { kind: "error", text: RECOVERY_TEXT.noCode };
      case "bad_code":
        return { kind: "error", text: RECOVERY_TEXT.badCode(e.triesLeft ?? 0) };
      case "pin_length":
        return { kind: "error", text: RECOVERY_TEXT.pinLength };
      case "pin_mismatch":
        return { kind: "error", text: RECOVERY_TEXT.pinMismatch };
      case "pin_weak":
        return { kind: "error", text: RECOVERY_TEXT.pinWeak };
      default:
        return { kind: "error", text: RECOVERY_TEXT.offline };
    }
  }
}

/** Akhir kunci pemulihan yang terakhir diketahui; dipertahankan selama aplikasi terbuka agar membuka ulang dialog tetap menampilkan hitung mundur. */
let lockUntil = 0;
export const getRecoveryLock = () => lockUntil;
export const setRecoveryLock = (t: number) => {
  lockUntil = t;
};

/** "11 Des 2026 · 14:52" dari label bilah atas tanpa nama hari. */
export const recoveryTimeLabel = (label: string) => label.split(" ").slice(1).join(" ");
