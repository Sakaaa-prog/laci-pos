import { afterEach, describe, expect, it } from "vitest";
import { createApi } from "./api";
import { getOnline, probe, setOnline } from "./connectivity";
import { nextDelay } from "./runner";

afterEach(() => setOnline(true));

describe("probe", () => {
  it("jawaban HTTP apa pun berarti online, galat berarti offline", async () => {
    expect(await probe((() => Promise.resolve(new Response("", { status: 503 }))) as unknown as typeof fetch)).toBe(true);
    expect(getOnline()).toBe(true);
    expect(await probe((() => Promise.reject(new TypeError("net"))) as unknown as typeof fetch)).toBe(false);
    expect(getOnline()).toBe(false);
  });
  it("waktu habis dianggap offline", async () => {
    const hang = ((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal?.addEventListener("abort", () => rej(new Error("abort"))))) as unknown as typeof fetch;
    expect(await probe(hang, "/health", 20)).toBe(false);
  });
});

describe("api melaporkan hasil jaringan", () => {
  it("gagal fetch menjadikan offline, respons menjadikan online", async () => {
    const down = createApi({ getToken: async () => "t", fetchImpl: (() => Promise.reject(new TypeError("x"))) as unknown as typeof fetch });
    await expect(down.snapshot()).rejects.toThrow();
    expect(getOnline()).toBe(false);
    const up = createApi({ getToken: async () => "t", fetchImpl: (() => Promise.resolve(new Response("{}", { status: 401 }))) as unknown as typeof fetch });
    await expect(up.snapshot()).rejects.toThrow();
    expect(getOnline()).toBe(true);
  });
});

describe("nextDelay", () => {
  it("normal bila tidak gagal, lalu backoff eksponensial dengan batas 60 detik", () => {
    expect(nextDelay(0, 15000)).toBe(15000);
    expect([1, 2, 3, 4, 5, 6, 9].map((n) => nextDelay(n, 15000))).toEqual([2000, 4000, 8000, 16000, 32000, 60000, 60000]);
  });
});
