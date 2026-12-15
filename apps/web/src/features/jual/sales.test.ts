import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { LaciDB } from "../../db/schema";
import { createSale, isStorageFull } from "./sales";

describe("penyimpanan penuh", () => {
  it("mengenali QuotaExceededError langsung maupun terbungkus", () => {
    expect(isStorageFull(Object.assign(new Error("x"), { name: "QuotaExceededError" }))).toBe(true);
    expect(isStorageFull({ name: "AbortError", inner: { name: "QuotaExceededError" } })).toBe(true);
    expect(isStorageFull(new Error("lain"))).toBe(false);
    expect(isStorageFull(null)).toBe(false);
  });
  it("kegagalan tulis membatalkan seluruh transaksi: tidak ada nomor struk terpakai, penjualan, atau antrean setengah jadi", async () => {
    const db = new LaciDB(`kuota-${Math.random()}`);
    db.outbox.hook("creating", () => {
      throw Object.assign(new Error("penuh"), { name: "QuotaExceededError" });
    });
    const shift = { id: "s", registerId: "r" } as never;
    await expect(createSale(db, { shift, cashier: { id: "c", name: "K" }, cart: [{ productId: null, name: "Kopi", detail: "", unit: 1000, qty: 1, modifiers: [] } as never], discountPercent: 0, payment: { method: "tunai", tendered: 1000, reference: null } })).rejects.toBeTruthy();
    expect(await db.transactions.count()).toBe(0);
    expect(await db.meta.get("receiptCounter")).toBeUndefined();
  });
});
