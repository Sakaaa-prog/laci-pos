import { describe, expect, it } from "vitest";
import { RECOVERY_ALPHABET, checkRecoveryPin, formatRecoveryCode, normalizeRecoveryCode } from "./recovery";

describe("kode pemulihan", () => {
  it("alfabet 32 karakter tanpa 0, O, 1, I", () => {
    expect(RECOVERY_ALPHABET).toHaveLength(32);
    expect(RECOVERY_ALPHABET).not.toMatch(/[01OI]/);
    expect(256 % RECOVERY_ALPHABET.length).toBe(0); // pemetaan byte tanpa bias
  });
  it("format otomatis: huruf besar, tanda hubung per 4, maksimal 12 karakter", () => {
    expect(formatRecoveryCode("ab3k")).toBe("AB3K");
    expect(formatRecoveryCode("ab3kx9m2")).toBe("AB3K-X9M2");
    expect(formatRecoveryCode("ab3k-x9m2 pq7r zzzz")).toBe("AB3K-X9M2-PQ7R");
    expect(formatRecoveryCode("")).toBe("");
  });
  it("normalisasi menolak panjang salah dan karakter di luar alfabet", () => {
    expect(normalizeRecoveryCode("ab3k-x9m2-pq7r")).toBe("AB3KX9M2PQ7R");
    expect(normalizeRecoveryCode("AB3K-X9M2")).toBeNull();
    expect(normalizeRecoveryCode("AB3K-X9M2-PQ70")).toBeNull();
    expect(normalizeRecoveryCode("AB3K-X9M2-PQ7I")).toBeNull();
  });
  it("PIN baru diperiksa berurutan: panjang, kecocokan, kelemahan", () => {
    expect(checkRecoveryPin("12", "12")).toBe("pin_length");
    expect(checkRecoveryPin("2468", "2469")).toBe("pin_mismatch");
    expect(checkRecoveryPin("1234", "1234")).toBe("pin_weak");
    expect(checkRecoveryPin("4321", "4321")).toBe("pin_weak");
    expect(checkRecoveryPin("7777", "7777")).toBe("pin_weak");
    expect(checkRecoveryPin("2468", "2468")).toBeNull();
  });
});
