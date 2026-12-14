#!/usr/bin/env node
/**
 * Demo lokal satu perintah: `pnpm demo`.
 * Menyalakan API demo (data tersimpan di .data/demo, berisi riwayat penjualan 7 hari) dan PWA hasil build (http://localhost:4173),
 * lalu mencetak tautan aktivasi untuk tablet kasir dan HP pemilik. Data tahan restart; `pnpm demo:reset` mengosongkan dan mengisi ulang.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = join(root, ".data", "demo");
const API = "http://localhost:8787";
const WEB = "http://localhost:4173";

if (process.argv.includes("--reset")) {
  rmSync(data, { recursive: true, force: true });
  console.log("Data demo dihapus. Jalankan `pnpm demo` untuk membuatnya lagi.");
  process.exit(0);
}

const up = async (url) => fetch(url, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok || r.status < 500, () => false);
const children = [];
const run = (args) => {
  const c = spawn("pnpm", args, { cwd: root, stdio: ["ignore", "inherit", "inherit"] });
  children.push(c);
  return c;
};

if (!existsSync(join(root, "apps/web/dist/index.html")) || process.argv.includes("--build")) {
  console.log("Membangun PWA…");
  const r = spawnSync("pnpm", ["--filter", "@laci/web", "build"], { cwd: root, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
if (!(await up(`${API}/health`))) run(["--filter", "@laci/api", "dev:demo"]);
if (!(await up(WEB))) run(["--filter", "@laci/web", "preview"]);
for (let i = 0; i < 120 && !((await up(`${API}/health`)) && (await up(WEB))); i++) await new Promise((r) => setTimeout(r, 1000));
if (!((await up(`${API}/health`)) && (await up(WEB)))) {
  console.error("Server belum menyala.");
  process.exit(1);
}

const link = async (kind) => {
  const r = await fetch(`${API}/__dev/link?kind=${kind}`, { method: "POST" });
  return `${WEB}/aktivasi?t=${(await r.json()).token}`;
};
console.log(`\nLaci demo siap: ${WEB}\n`);
console.log(`Tablet kasir (Dimas 1111, Rina 2222), lebar ≥ 768 px:\n  ${await link("register")}\n`);
console.log(`HP pemilik (Hendra 9999):\n  ${await link("owner")}\n`);
console.log("Tautan sekali pakai (tablet baru mencabut tablet lama). Tekan Ctrl+C untuk menghentikan server; data tersimpan.");
const stop = () => { children.forEach((c) => c.kill()); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
if (children.length === 0) process.exit(0);
