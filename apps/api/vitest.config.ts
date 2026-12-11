import { defineConfig } from "vitest/config";

// PGlite (Postgres WASM) per berkas tes memakai memori besar dan hash PIN argon2id/PBKDF2 lambat saat CPU sibuk:
// batas waktu longgar dan paralelisme dibatasi agar tes stabil dan hemat memori tanpa mengurangi cakupan.
export default defineConfig({
  test: { testTimeout: 30_000, hookTimeout: 60_000, pool: "forks", poolOptions: { forks: { minForks: 1, maxForks: 3 } } },
});
