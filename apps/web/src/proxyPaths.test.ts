import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { API_PROXY_PATHS } from "../proxyPaths";

describe("proksi Vite", () => {
  it("rute pengembangan /__dev tidak diteruskan (tidak terjangkau lewat --host)", () => {
    expect(API_PROXY_PATHS.some((p) => p.startsWith("/__dev"))).toBe(false);
  });
  it("rute push, auth, dan void diteruskan", () => {
    for (const p of ["/push", "/auth", "/void", "/sync", "/reports", "/users"]) expect(API_PROXY_PATHS).toContain(p);
  });
  it("tidak ada berkas statis (public/) yang namanya diawali rute API: proksi akan menangkapnya (mis. /push-sw.js)", () => {
    const files = readdirSync(join(import.meta.dirname, "../public"));
    for (const f of files) for (const p of API_PROXY_PATHS) expect(`/${f}`.startsWith(p), `/${f} bentrok dengan proksi ${p}`).toBe(false);
  });
});
