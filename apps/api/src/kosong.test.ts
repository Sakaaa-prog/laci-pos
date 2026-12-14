import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { menuSaveResponseSchema } from "@laci/shared";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { withTenant } from "./db/sql";
import { createCategory, createOutlet, createTenant, createUser, linkDevice } from "./provisioning";
import { createTestDb } from "./test-db";
import { AUTH, userToken } from "./test-auth";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
});
afterAll(() => db.close());

describe("katalog kosong", () => {
  it("menu pertama pada gerai tanpa menu: ID dari klien (UUID), urutan 0, bukan NaN", async () => {
    const app = createApp({ db, limits: { pinPerMin: 100000 } });
    const tenantId = await createTenant(db, { name: "Gerai Baru" });
    const outletId = await createOutlet(db, { tenantId, name: "Gerai Baru", code: "GBR" });
    const ownerId = await createUser(db, { tenantId, name: "Pemilik", role: "owner", pin: "2468", outletIds: [outletId] });
    const categoryId = await createCategory(db, { tenantId, name: "Kopi" });
    const l = await linkDevice(db, { tenantId, outletId, kind: "owner", name: "HP" });
    const dev = ((await (await app.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: l.token }) })).json()) as { deviceToken: string }).deviceToken;
    const auth = await userToken(app, dev, ownerId, "2468");
    const empty = await app.request("/menu", { headers: { Authorization: `Bearer ${dev}`, [AUTH]: auth } });
    expect(((await empty.json()) as { items: unknown[] }).items).toEqual([]);

    const form = new FormData();
    const id = crypto.randomUUID();
    form.set("data", JSON.stringify({ id, auditId: crypto.randomUUID(), name: "Kopi Susu", price: 22000, categoryId, hasModifiers: false, active: true }));
    const res = await app.request("/menu", { method: "POST", headers: { Authorization: `Bearer ${dev}`, [AUTH]: auth }, body: form });
    expect(res.status).toBe(200);
    expect(menuSaveResponseSchema.parse(await res.json()).item.id).toBe(id);
    const rows = await withTenant(db, tenantId, async (tx) => (await tx.query<{ sort: number }>("SELECT sort FROM products")).rows);
    expect(rows).toEqual([{ sort: 0 }]);
  });
});
