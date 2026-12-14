import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Penjaga kebersihan desain: sisa prototipe (fitur pelanggan, baris void merah di Riwayat) tidak boleh masuk aplikasi. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
}
const files = sources(join(import.meta.dirname));

describe("kebersihan desain", () => {
  it("tidak ada fitur nama pelanggan (hanya nama kasir)", () => {
    for (const f of files) {
      const t = readFileSync(f, "utf8");
      expect(t, f).not.toMatch(/Bu Ratna|· Pelanggan:|customerName|namaPelanggan/);
    }
  });
  it("rincian Riwayat tidak menampilkan baris merah 'Void: alasan · disetujui nama' (kode mati di desain)", () => {
    for (const f of files.filter((x) => x.includes("riwayat"))) {
      const t = readFileSync(f, "utf8");
      expect(t, f).not.toMatch(/voidInfo|hasVoidInfo|· disetujui /);
    }
  });
});
