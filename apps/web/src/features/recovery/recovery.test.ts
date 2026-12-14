import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Api } from "../../sync/api";
import { ApiError } from "../../sync/api";
import { setOnline } from "../../sync/connectivity";
import { recoveryTimeLabel, submitRecovery } from "./recovery";

const apiThrowing = (e: unknown) => ({ recover: vi.fn().mockRejectedValue(e) }) as unknown as Api;
beforeEach(() => setOnline(true));

describe("submitRecovery", () => {
  it("offline: tanpa memanggil server", async () => {
    setOnline(false);
    const api = { recover: vi.fn() } as unknown as Api;
    expect(await submitRecovery(api, "X", "2468", "2468")).toEqual({ kind: "error", text: "Pemulihan PIN memerlukan koneksi internet." });
    expect(api.recover).not.toHaveBeenCalled();
  });
  it("sukses", async () => {
    expect(await submitRecovery({ recover: vi.fn().mockResolvedValue(undefined) } as unknown as Api, "X", "2468", "2468")).toEqual({ kind: "ok" });
  });
  it("memetakan galat server ke teks desain", async () => {
    const text = async (e: ApiError) => ((await submitRecovery(apiThrowing(e), "X", "2468", "2468")) as { text: string }).text;
    expect(await text(new ApiError(400, "no_code"))).toBe("Kode pemulihan belum dibuat. Hubungi penyedia Laci untuk mengatur ulang PIN pemilik.");
    expect(await text(new ApiError(401, "bad_code", undefined, undefined, 3))).toBe("Kode pemulihan tidak sesuai. Sisa percobaan 3.");
    expect(await text(new ApiError(400, "pin_length"))).toBe("PIN harus 4 digit.");
    expect(await text(new ApiError(400, "pin_mismatch"))).toBe("PIN dan pengulangannya tidak sama.");
    expect(await text(new ApiError(400, "pin_weak"))).toBe("PIN terlalu mudah ditebak. Hindari 1234 atau empat angka yang sama.");
  });
  it("kunci dari server: akhir kunci dihitung dari jam perangkat + sisa detik", async () => {
    expect(await submitRecovery(apiThrowing(new ApiError(423, "locked", undefined, 900)), "X", "2468", "2468", 1_000_000)).toEqual({ kind: "locked", until: 1_900_000 });
  });
  it("galat jaringan dianggap offline", async () => {
    expect(await submitRecovery(apiThrowing(new TypeError("fetch")), "X", "2468", "2468")).toMatchObject({ kind: "error" });
  });
});

describe("label waktu", () => {
  it("membuang nama hari", () => expect(recoveryTimeLabel("Jum 11 Des 2026 · 14:52")).toBe("11 Des 2026 · 14:52"));
});
