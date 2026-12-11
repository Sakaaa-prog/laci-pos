import { createHash, createHmac } from "node:crypto";
import type { ObjectStorage } from "./objectStorage";

/** Tanda tangan AWS Signature V4 (tanpa SDK). Dipakai untuk S3, Cloudflare R2, MinIO. */
export interface SignInput {
  method: string;
  url: URL;
  /** Header yang ikut ditandatangani (nama huruf kecil). Harus memuat `host`, `x-amz-date`, dan `x-amz-content-sha256`. */
  headers: Record<string, string>;
  payloadHash: string;
  region: string;
  service?: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Format `YYYYMMDDTHHMMSSZ`. */
  amzDate: string;
}

const sha256 = (s: string | Uint8Array) => createHash("sha256").update(s).digest("hex");
const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data).digest();

/** Pengodean URI ala SigV4: setiap segmen jalur dikodekan, "/" dipertahankan. */
const encodePath = (p: string) => p.split("/").map((s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");

export function signV4(i: SignInput): string {
  const service = i.service ?? "s3";
  const date = i.amzDate.slice(0, 8);
  const names = Object.keys(i.headers).sort();
  const canonicalHeaders = names.map((n) => `${n}:${i.headers[n]!.trim().replace(/\s+/g, " ")}\n`).join("");
  const signedHeaders = names.join(";");
  const query = [...i.url.searchParams.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  const canonical = [i.method, encodePath(decodeURIComponent(i.url.pathname)), query, canonicalHeaders, signedHeaders, i.payloadHash].join("\n");
  const scope = `${date}/${i.region}/${service}/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", i.amzDate, scope, sha256(canonical)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${i.secretAccessKey}`, date), i.region), service), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(toSign).digest("hex");
  return `AWS4-HMAC-SHA256 Credential=${i.accessKeyId}/${scope},SignedHeaders=${signedHeaders},Signature=${signature}`;
}

export interface S3Config {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Kosong untuk AWS S3. Untuk R2/MinIO: alamat endpoint, mis. https://<akun>.r2.cloudflarestorage.com */
  endpoint?: string;
  /** Alamat berbentuk jalur (/bucket/key). Otomatis bila endpoint diisi. */
  forcePathStyle?: boolean;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

const TYPE_BY_EXT: Record<string, string> = { jpg: "image/jpeg", png: "image/png" };

/** Penyimpanan objek S3-kompatibel (foto menu). Mengikuti antarmuka `ObjectStorage`; kunci objek sama dengan penyimpanan lokal. */
export class S3ObjectStorage implements ObjectStorage {
  private readonly f: typeof fetch;
  constructor(private readonly c: S3Config) {
    this.f = c.fetchImpl ?? fetch;
  }

  private urlFor(key: string): URL {
    if (key.includes("..") || key.startsWith("/")) throw new Error("Kunci objek tidak valid.");
    const path = encodePath(key);
    if (this.c.endpoint) return new URL(`${this.c.endpoint.replace(/\/+$/, "")}/${this.c.bucket}/${path}`);
    if (this.c.forcePathStyle) return new URL(`https://s3.${this.c.region}.amazonaws.com/${this.c.bucket}/${path}`);
    return new URL(`https://${this.c.bucket}.s3.${this.c.region}.amazonaws.com/${path}`);
  }

  private async send(method: "PUT" | "GET" | "DELETE", key: string, body?: Uint8Array, contentType?: string): Promise<Response> {
    const url = this.urlFor(key);
    const amzDate = (this.c.now?.() ?? new Date()).toISOString().replace(/[:-]|\.\d{3}/g, "");
    const payloadHash = sha256(body ?? "");
    const headers: Record<string, string> = { host: url.host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
    if (contentType) headers["content-type"] = contentType;
    const authorization = signV4({ method, url, headers, payloadHash, region: this.c.region, accessKeyId: this.c.accessKeyId, secretAccessKey: this.c.secretAccessKey, amzDate });
    const { host: _host, ...sendHeaders } = headers; // host diisi otomatis oleh fetch
    void _host;
    return this.f(url, { method, headers: { ...sendHeaders, Authorization: authorization }, body: body ? Buffer.from(body) : undefined });
  }

  async put(key: string, bytes: Uint8Array, contentType: string) {
    const r = await this.send("PUT", key, bytes, contentType);
    if (!r.ok) throw new Error(`Penyimpanan objek menolak PUT (${r.status}).`);
  }

  async get(key: string) {
    const r = await this.send("GET", key);
    if (r.status === 404 || r.status === 403 || r.status === 410) return null; // 403 dari S3 untuk kunci yang tidak ada tanpa izin ListBucket
    if (!r.ok) throw new Error(`Penyimpanan objek menolak GET (${r.status}).`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    return { bytes, contentType: TYPE_BY_EXT[key.split(".").pop() ?? ""] ?? r.headers.get("content-type") ?? "application/octet-stream" };
  }

  async delete(key: string) {
    const r = await this.send("DELETE", key);
    if (!r.ok && r.status !== 404) throw new Error(`Penyimpanan objek menolak DELETE (${r.status}).`);
  }
}
