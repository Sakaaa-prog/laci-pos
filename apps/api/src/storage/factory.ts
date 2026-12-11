import { LocalObjectStorage, type ObjectStorage } from "./objectStorage";
import { S3ObjectStorage } from "./s3";

type Env = Record<string, string | undefined>;

/**
 * Pilih penyimpanan foto dari lingkungan. `STORAGE_DRIVER` kosong atau `local` memakai folder lokal (bawaan);
 * `s3` memakai S3/R2/MinIO dan menuntut S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY. Konfigurasi kurang melempar galat saat start.
 */
export function createStorage(env: Env, fetchImpl?: typeof fetch): ObjectStorage {
  const driver = (env.STORAGE_DRIVER || "local").toLowerCase();
  if (driver === "local") return new LocalObjectStorage(env.OBJECT_DIR || ".data/objects");
  if (driver !== "s3") throw new Error(`STORAGE_DRIVER tidak dikenal: ${driver} (pilihan: local, s3).`);
  const missing = ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"].filter((k) => !env[k]);
  if (missing.length) throw new Error(`STORAGE_DRIVER=s3 membutuhkan ${missing.join(", ")}.`);
  return new S3ObjectStorage({
    bucket: env.S3_BUCKET!,
    region: env.S3_REGION || "auto",
    accessKeyId: env.S3_ACCESS_KEY_ID!,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: env.S3_FORCE_PATH_STYLE === "true",
    fetchImpl,
  });
}
