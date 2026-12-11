import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { createTestDb } from "./test-db";

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
});
afterAll(() => db.close());

describe("GET /health", () => {
  it("melapor ok bila basis data terjangkau", async () => {
    const res = await createApp({ db }).request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", db: true });
  });
  it("melapor 503 bila basis data gagal", async () => {
    const broken = { query: () => Promise.reject(new Error("putus")), exec: () => Promise.resolve(), transaction: () => Promise.reject(new Error("putus")) };
    const res = await createApp({ db: broken }).request("/health");
    expect(res.status).toBe(503);
  });
});

describe("migrate", () => {
  it("idempoten: pemanggilan kedua tidak menerapkan apa pun", async () => {
    expect(await migrate(db)).toEqual([]);
  });
  it("menyediakan fungsi app_tenant_id yang membaca pengaturan sesi", async () => {
    await db.exec("SET app.tenant_id = '11111111-1111-1111-1111-111111111111'");
    const r = await db.query<{ t: string }>("SELECT app_tenant_id()::text AS t");
    expect(r.rows[0]?.t).toBe("11111111-1111-1111-1111-111111111111");
  });
});
