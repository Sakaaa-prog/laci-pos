import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { migrate } from "./db/migrate";
import { createDevRoutes, hostName, isLoopback } from "./devRoutes";
import { linkDevice, seedKedaiPelita } from "./provisioning";
import { createTestDb } from "./test-db";

let db: Awaited<ReturnType<typeof createTestDb>>;
let seed: Awaited<ReturnType<typeof seedKedaiPelita>>;

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
  seed = await seedKedaiPelita(db);
});
afterAll(() => db.close());

const DEV_PATHS: [string, string][] = [["GET", "/__dev/stats"], ["POST", "/__dev/link?kind=owner"], ["POST", "/__dev/reset"], ["POST", "/__dev/unlock"], ["GET", "/__dev/push-log"], ["POST", "/__dev/push-log/clear"]];

describe("rute /__dev tidak ada di server produksi", () => {
  it("createApp (dipakai server.ts) tidak punya satu pun rute /__dev", async () => {
    const prod = createApp({ db });
    const link = await linkDevice(db, { tenantId: seed.tenantId, outletId: seed.outletId, kind: "owner", name: "HP" });
    const deviceToken = ((await (await prod.request("/devices/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: link.token }) })).json()) as { deviceToken: string }).deviceToken;
    for (const [method, path] of DEV_PATHS) {
      expect([401, 404], `${method} ${path} tanpa token`).toContain((await prod.request(path, { method })).status); // tidak pernah 2xx
      expect((await prod.request(path, { method, headers: { Authorization: `Bearer ${deviceToken}` } })).status, `${method} ${path} dengan token perangkat sah`).toBe(404);
    }
  });

  it("server dev menolak dibuat bila NODE_ENV=production", () => {
    const old = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      expect(() => createDevRoutes(db, seed)).toThrow(/produksi/);
    } finally {
      process.env.NODE_ENV = old;
    }
  });
});

describe("rute /__dev hanya dapat dipanggil dari localhost", () => {
  const dev = (remote: string | undefined) => createDevRoutes(db, seed, { remoteAddress: () => remote });
  const hit = (remote: string | undefined, headers: Record<string, string> = { Host: "localhost:8787" }) => dev(remote).request("/__dev/stats", { headers });

  it("soket loopback dengan Host localhost diterima", async () => {
    for (const r of ["127.0.0.1", "::1", "::ffff:127.0.0.1", "127.0.0.2"]) expect((await hit(r)).status, r).toBe(200);
    expect((await hit("127.0.0.1", { Host: "127.0.0.1:8787" })).status).toBe(200);
    expect((await hit("::1", { Host: "[::1]:8787" })).status).toBe(200);
  });

  it("soket dari jaringan lain ditolak (HP di Wi-Fi yang sama, internet)", async () => {
    for (const r of ["192.168.18.6", "10.0.0.5", "203.0.113.9", "fe80::1", "::ffff:192.168.18.6", undefined]) expect((await hit(r)).status, String(r)).toBe(403);
    // semua rute dijaga, bukan hanya stats
    for (const [method, path] of DEV_PATHS) expect((await dev("192.168.18.6").request(path, { method, headers: { Host: "localhost:8787" } })).status, `${method} ${path}`).toBe(403);
  });

  it("Host bukan localhost (DNS rebinding) dan permintaan lewat proksi ditolak walau soketnya loopback", async () => {
    expect((await hit("127.0.0.1", { Host: "evil.example.com" })).status).toBe(403);
    expect((await hit("127.0.0.1", { Host: "192.168.18.6:5173" })).status).toBe(403);
    expect((await hit("127.0.0.1", { Host: "localhost:8787", "X-Forwarded-For": "203.0.113.9" })).status).toBe(403);
    expect((await hit("127.0.0.1", { Host: "localhost:8787", Forwarded: "for=203.0.113.9" })).status).toBe(403);
    expect((await hit("127.0.0.1", {})).status).toBe(403); // tanpa Host
  });

  it("pembantu: isLoopback dan hostName", () => {
    expect(isLoopback("127.0.0.1") && isLoopback("::1") && isLoopback("::ffff:127.0.0.1")).toBe(true);
    expect(isLoopback("128.0.0.1") || isLoopback("") || isLoopback(undefined) || isLoopback("::2")).toBe(false);
    expect(hostName("LocalHost:8787")).toBe("localhost");
    expect(hostName("[::1]:8787")).toBe("[::1]");
  });
});
