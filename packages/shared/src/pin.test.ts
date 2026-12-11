import { describe, expect, it } from "vitest";
import { hashPin, randomSalt, verifyPin } from "./pin";

describe("PIN", () => {
  it("memverifikasi PIN benar dan menolak yang salah", async () => {
    const salt = randomSalt();
    const h = await hashPin("1111", salt);
    expect(await verifyPin("1111", salt, h)).toBe(true);
    expect(await verifyPin("1112", salt, h)).toBe(false);
  });
  it("garam berbeda menghasilkan hash berbeda", async () => {
    expect(await hashPin("1111", randomSalt())).not.toBe(await hashPin("1111", randomSalt()));
  });
});
