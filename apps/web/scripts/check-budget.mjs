#!/usr/bin/env node
/**
 * Memeriksa ukuran hasil build terhadap `bundle-budget.json`: JS entri (gzip), JS potongan malas (gzip), CSS (gzip),
 * total berkas yang di-precache service worker (JS, CSS, HTML, woff2, png, svg; sama dengan workbox globPatterns), dan jumlah entri.
 * Keluar 1 hanya bila melewati anggaran. Dijalankan otomatis oleh `pnpm --filter @laci/web build` (jadi oleh `pnpm check`).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const budget = JSON.parse(readFileSync(join(root, "bundle-budget.json"), "utf8"));

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = walk(dist).map((f) => f.replaceAll("\\", "/"));
const gz = (f) => gzipSync(readFileSync(f)).length;

const html = readFileSync(join(dist, "index.html"), "utf8");
const entryNames = [...html.matchAll(/assets\/([^"']+\.js)/g)].map((m) => m[1]);
const js = files.filter((f) => /assets\/.+\.js$/.test(f));
const entry = js.filter((f) => entryNames.some((n) => f.endsWith(n)));
const lazy = js.filter((f) => !entry.includes(f));
const css = files.filter((f) => /\.css$/.test(f));
const precache = files.filter((f) => /\.(js|css|html|woff2|png|svg)$/.test(f) && !/(^|\/)(sw|workbox-[^/]+)\.js$/.test(f) && !/sw-notif\.js$/.test(f));

const m = {
  entryJsGzip: entry.reduce((a, f) => a + gz(f), 0),
  lazyJsGzipTotal: lazy.reduce((a, f) => a + gz(f), 0),
  cssGzip: css.reduce((a, f) => a + gz(f), 0),
  precacheTotal: precache.reduce((a, f) => a + statSync(f).size, 0),
  precacheEntries: precache.length,
};
let bad = 0;
console.log("Anggaran ukuran build:");
for (const [k, v] of Object.entries(m)) {
  const lim = budget[k];
  const ok = v <= lim;
  if (!ok) bad++;
  console.log(`  ${ok ? "ok " : "LEBIH"} ${k.padEnd(18)} ${String(v).padStart(9)} / ${String(lim).padStart(9)} (${Math.round((v / lim) * 100)}%)`);
}
if (lazy.length === 0) {
  console.log("  LEBIH tidak ada potongan kode malas (layar pemilik harus dipisah)");
  bad++;
}
if (bad) {
  console.error(`Build melewati anggaran ukuran (${bad} butir). Periksa dependensi baru atau naikkan bundle-budget.json dengan sadar.`);
  process.exit(1);
}
