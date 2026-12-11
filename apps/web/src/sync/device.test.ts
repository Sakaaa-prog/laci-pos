import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Snapshot } from "@laci/shared";
import { LaciDB } from "../db/schema";
import { applySnapshot } from "../db/snapshot";
import { createApi } from "./api";
import { getDevice, handleActivationUrl, refreshSnapshot } from "./device";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
  cursor: 5,
  tenant: { id: uuid(1), name: "Kedai Pelita" },
  outlet: { id: uuid(2), name: "Kedai Pelita", timezone: "Asia/Makassar", registerCount: 1 },
  register: { id: uuid(3), name: "Laci 1", code: "L1", lastReceiptNo: 0 },
  users: [{ id: uuid(4), name: "Dimas Pratama", role: "cashier", pinSalt: "s", pinHash: "h", active: true, pinUnlockedAt: null, schedule: { label: "Pagi 07:00–15:00", startMinute: 420, endMinute: 900 } }],
  categories: [{ id: uuid(5), name: "Kopi", sort: 0 }],
  products: [{ id: uuid(6), categoryId: uuid(5), name: "Kopi Susu", price: 22000, barcode: null, sku: null, sort: 0, photoUrl: null }],
  modifierGroups: [{ id: uuid(7), name: "Ukuran", selection: "single", required: true, sort: 0 }],
  modifierOptions: [{ id: uuid(8), groupId: uuid(7), name: "Besar", priceDelta: 4000, isDefault: false, sort: 1 }],
  productModifierGroups: [{ productId: uuid(6), groupId: uuid(7) }],
  ...over,
});

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

let db: LaciDB;
beforeEach(() => {
  db = new LaciDB(`uji-${Math.random()}`);
});

describe("applySnapshot", () => {
  it("menyimpan master data dan mengganti isi lama seluruhnya", async () => {
    await applySnapshot(db, snap());
    expect(await db.products.count()).toBe(1);
    await applySnapshot(db, snap({ products: [], cursor: 9 }));
    expect(await db.products.count()).toBe(0);
    expect((await db.meta.get("cursor"))?.value).toBe(9);
    expect(await db.users.count()).toBe(1);
  });
});

describe("handleActivationUrl", () => {
  it("menukar tautan, menyimpan token dan snapshot, lalu mengganti alamat ke /", async () => {
    const fetchImpl = vi.fn((url: RequestInfo | URL) =>
      String(url).endsWith("/devices/activate")
        ? json(200, { deviceToken: "tok-perangkat", device: { id: uuid(9), kind: "register", name: "Tablet 1" } })
        : json(200, snap()),
    ) as unknown as typeof fetch;
    const replace = vi.fn();
    const api = createApi({ getToken: async () => undefined, fetchImpl });
    const out = await handleActivationUrl(db, api, { pathname: "/aktivasi", search: "?t=abc" }, { replaceState: replace });
    expect(out.status).toBe("ok");
    expect(replace).toHaveBeenCalledWith(null, "", "/");
    expect((await getDevice(db))?.token).toBe("tok-perangkat");
    expect(await db.products.count()).toBe(1);
  });

  it("tautan ditolak: tidak ada token tersimpan, alamat tetap diganti", async () => {
    const api = createApi({ getToken: async () => undefined, fetchImpl: (() => json(410, { error: "used" })) as unknown as typeof fetch });
    const replace = vi.fn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const out = await handleActivationUrl(db, api, { pathname: "/aktivasi", search: "?t=abc" }, { replaceState: replace });
    expect(out.status).toBe("failed");
    expect(await getDevice(db)).toBeUndefined();
    expect(replace).toHaveBeenCalled();
  });

  it("alamat lain diabaikan", async () => {
    const api = createApi({ getToken: async () => undefined });
    expect((await handleActivationUrl(db, api, { pathname: "/", search: "" }, { replaceState: vi.fn() })).status).toBe("none");
  });
});

describe("refreshSnapshot", () => {
  it("dilewati bila perangkat belum aktif", async () => {
    const api = createApi({ getToken: async () => undefined, fetchImpl: (() => json(200, snap())) as unknown as typeof fetch });
    expect(await refreshSnapshot(db, api)).toBe("skipped");
  });
  it("menandai perangkat dicabut saat server menjawab 401", async () => {
    await db.meta.put({ key: "device", value: { token: "t", id: uuid(9), kind: "register", name: "x" } });
    const api = createApi({ getToken: async () => "t", fetchImpl: (() => json(401, { error: "unauthorized" })) as unknown as typeof fetch });
    expect(await refreshSnapshot(db, api)).toBe("revoked");
    expect((await db.meta.get("revoked"))?.value).toBe(true);
  });
  it("kegagalan jaringan tidak menghapus data lokal", async () => {
    await applySnapshot(db, snap());
    await db.meta.put({ key: "device", value: { token: "t", id: uuid(9), kind: "register", name: "x" } });
    const api = createApi({ getToken: async () => "t", fetchImpl: (() => Promise.reject(new TypeError("offline"))) as unknown as typeof fetch });
    expect(await refreshSnapshot(db, api)).toBe("error");
    expect(await db.products.count()).toBe(1);
  });
});
