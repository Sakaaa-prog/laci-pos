import { describe, expect, it } from "vitest";
import { createStorage } from "./factory";
import { LocalObjectStorage } from "./objectStorage";
import { S3ObjectStorage, signV4 } from "./s3";

describe("tanda tangan SigV4", () => {
  it("cocok dengan contoh resmi AWS (GET objek dengan Range)", () => {
    const auth = signV4({
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      headers: { host: "examplebucket.s3.amazonaws.com", range: "bytes=0-9", "x-amz-content-sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "x-amz-date": "20130524T000000Z" },
      payloadHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      region: "us-east-1",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      amzDate: "20130524T000000Z",
    });
    expect(auth).toBe("AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
  });
});

/** Tiruan S3: menyimpan objek di memori dan mencatat permintaan. */
function fakeS3() {
  const objects = new Map<string, { body: Uint8Array; type: string | null }>();
  const calls: { method: string; url: string; headers: Record<string, string> }[] = [];
  const f = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    calls.push({ method: init?.method ?? "GET", url: url.toString(), headers });
    const key = url.pathname;
    if (init?.method === "PUT") {
      objects.set(key, { body: new Uint8Array(init.body as Buffer), type: headers["content-type"] ?? null });
      return new Response(null, { status: 200 });
    }
    if (init?.method === "DELETE") {
      objects.delete(key);
      return new Response(null, { status: 204 });
    }
    const o = objects.get(key);
    return o ? new Response(Buffer.from(o.body), { status: 200 }) : new Response("<Error/>", { status: 404 });
  }) as typeof fetch;
  return { f, objects, calls };
}

const cfg = { bucket: "laci-foto", region: "auto", accessKeyId: "AKID", secretAccessKey: "rahasia-uji", endpoint: "https://akun.r2.example.com", now: () => new Date("2026-01-02T03:04:05Z") };

describe("S3ObjectStorage", () => {
  it("put, get, delete memakai alamat jalur dan permintaan bertanda tangan; rahasia tidak dikirim", async () => {
    const s3 = fakeS3();
    const st = new S3ObjectStorage({ ...cfg, fetchImpl: s3.f });
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
    await st.put("tenant-1/foto.jpg", bytes, "image/jpeg");
    expect(s3.calls[0]!.url).toBe("https://akun.r2.example.com/laci-foto/tenant-1/foto.jpg");
    expect(s3.calls[0]!.headers["content-type"]).toBe("image/jpeg");
    expect(s3.calls[0]!.headers["x-amz-date"]).toBe("20260102T030405Z");
    expect(s3.calls[0]!.headers.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKID\/20260102\/auto\/s3\/aws4_request,SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date,Signature=[0-9a-f]{64}$/);
    expect(JSON.stringify(s3.calls)).not.toContain("rahasia-uji");
    const got = await st.get("tenant-1/foto.jpg");
    expect(got).toEqual({ bytes, contentType: "image/jpeg" });
    await st.delete("tenant-1/foto.jpg");
    expect(await st.get("tenant-1/foto.jpg")).toBeNull();
    await st.delete("tidak-ada.jpg"); // 404 pada delete diabaikan
  });

  it("alamat virtual-host untuk AWS tanpa endpoint; kunci berbahaya ditolak; galat server dilempar", async () => {
    const s3 = fakeS3();
    const aws = new S3ObjectStorage({ ...cfg, endpoint: undefined, region: "ap-southeast-1", fetchImpl: s3.f });
    await aws.put("a/b.png", new Uint8Array([1]), "image/png");
    expect(s3.calls[0]!.url).toBe("https://laci-foto.s3.ap-southeast-1.amazonaws.com/a/b.png");
    await expect(aws.get("../x.jpg")).rejects.toThrow("Kunci objek tidak valid");
    await expect(aws.get("/x.jpg")).rejects.toThrow("tidak valid");
    const bad = new S3ObjectStorage({ ...cfg, fetchImpl: (async () => new Response("", { status: 500 })) as typeof fetch });
    await expect(bad.put("k.jpg", new Uint8Array([1]), "image/jpeg")).rejects.toThrow("500");
    await expect(bad.get("k.jpg")).rejects.toThrow("500");
  });
});

describe("pemilihan penyimpanan dari lingkungan", () => {
  it("bawaan lokal; s3 hanya bila diminta dan lengkap", () => {
    expect(createStorage({})).toBeInstanceOf(LocalObjectStorage);
    expect(createStorage({ STORAGE_DRIVER: "local" })).toBeInstanceOf(LocalObjectStorage);
    expect(createStorage({ STORAGE_DRIVER: "s3", S3_BUCKET: "b", S3_ACCESS_KEY_ID: "a", S3_SECRET_ACCESS_KEY: "s" })).toBeInstanceOf(S3ObjectStorage);
    expect(() => createStorage({ STORAGE_DRIVER: "s3", S3_BUCKET: "b" })).toThrow("S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY");
    expect(() => createStorage({ STORAGE_DRIVER: "gcs" })).toThrow("tidak dikenal");
  });
});
