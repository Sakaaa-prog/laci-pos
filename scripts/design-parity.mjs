#!/usr/bin/env node
/**
 * Kesesuaian teks desain: mengekstrak teks yang terlihat (simpul teks, title, placeholder, aria-label, alt) dan literal teks dari skrip
 * pada docs/design/*.dc.html, lalu memeriksa apakah tiap potongan teks tetap (tanpa {{...}}) muncul di apps/web/src (kode dan tes).
 * Menulis docs/DESIGN-PARITY.md. Tidak pernah gagal (keluar 0): hanya laporan, bukan bagian `pnpm check`.
 * Pakai: node scripts/design-parity.mjs
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const designs = [
  ["Main.dc.html", "Tablet kasir dan pemilik (Main)"],
  ["Owner.dc.html", "HP pemilik (Owner)"],
];

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) {
      if (f === "node_modules" || f === "dist") continue;
      walk(p, out);
    } else if (/\.(tsx?|css|html|json)$/.test(f)) out.push(p);
  }
  return out;
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&middot;/g, "·").replace(/&mdash;/g, "—").replace(/&ndash;/g, "–").replace(/&hellip;/g, "…").replace(/&times;/g, "×").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const norm = (s) => decode(s).replace(/\s+/g, " ").trim();
/** Potongan teks tetap dari satu string: pisahkan pada {{...}}; abaikan potongan tanpa huruf atau terlalu pendek. */
const fragments = (s) => norm(s).split(/\{\{[^}]*\}\}/).map((x) => x.trim()).filter((x) => /\p{L}{2}/u.test(x) && x.length >= 3);

// Korpus kode: seluruh teks apps/web/src (semua berkas), dinormalkan.
const files = walk(join(root, "apps/web/src")).concat(walk(join(root, "packages/shared/src")));
const corpus = norm(files.map((f) => readFileSync(f, "utf8")).join("\n"));
const corpusLower = corpus.toLowerCase();


/** Pemindai literal string JavaScript secara berurutan (melewati komentar); templat dipecah pada ${...}. */
function* stringLiterals(src) {
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && src[i + 1] === "*") {
      i = src.indexOf("*/", i + 2);
      if (i < 0) return;
      i += 2;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      let buf = "";
      while (j < src.length && src[j] !== c) {
        if (src[j] === "\\") {
          buf += src[j + 1] === "n" ? " " : src[j + 1];
          j += 2;
        } else if (c === "`" && src[j] === "$" && src[j + 1] === "{") {
          let depth = 1;
          j += 2;
          while (j < src.length && depth) {
            if (src[j] === "{") depth++;
            else if (src[j] === "}") depth--;
            j++;
          }
          if (buf.trim()) yield buf;
          buf = "";
        } else if (src[j] === "\n" && c !== "`") break;
        else buf += src[j++];
      }
      if (buf.trim()) yield buf;
      i = j + 1;
    } else i++;
  }
}

function extract(html) {
  const items = []; // {screen, text, kind}
  const scriptMatch = html.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/);
  const script = scriptMatch ? scriptMatch[1] : "";
  const markup = html.slice(0, scriptMatch ? scriptMatch.index : html.length).replace(/<!doctype[^>]*>/i, "").replace(/<helmet>[\s\S]*?<\/helmet>/, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<!--[\s\S]*?-->/g, "");
  const stack = [];
  const screenOf = () => {
    for (let i = stack.length - 1; i >= 0; i--) if (/^is[A-Z]/.test(stack[i]) || /^(inApp|isLogin)$/.test(stack[i])) return stack[i];
    return "(umum)";
  };
  const tag = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = tag.exec(markup))) {
    if (m[4] !== undefined) {
      for (const f of fragments(m[4])) items.push({ screen: screenOf(), text: f, kind: "teks" });
      continue;
    }
    const [, close, name, attrs] = m;
    if (name === "sc-if") {
      if (close) stack.pop();
      else stack.push((attrs.match(/value="\{\{\s*!?([\w.]+)\s*\}\}"/) ?? [])[1] ?? "?");
      continue;
    }
    if (!close) for (const a of attrs.matchAll(/\b(title|placeholder|aria-label|alt)="([^"]*)"/g)) for (const f of fragments(a[2])) items.push({ screen: screenOf(), text: f, kind: a[1] });
  }
  // Literal teks dalam skrip (toast, label, pesan galat, data contoh).
  const seen = new Set();
  for (const lit of stringLiterals(script)) {
    const t = norm(lit);
    if (seen.has(t)) continue;
    seen.add(t);
    if (t.length < 4 || !/\p{L}{3}/u.test(t)) continue;
    if (/^[#.\w-]+$/.test(t) && !/^[A-Z]/.test(t)) continue; // kunci, kelas, warna
    if (/^[a-z]+([A-Z][a-z]*)+$/.test(t) || /=>|function|px\b|;\s*$|^\d/.test(t) || /^(rgba?|linear|var|calc)\(/.test(t)) continue;
    if (!/[ ,.:·]|^[A-Z]/.test(t)) continue;
    for (const f of fragments(t)) items.push({ screen: "(skrip: teks dinamis, toast, data contoh)", text: f, kind: "skrip" });
  }
  return items;
}

let report = `# Kesesuaian teks dengan desain

Dibuat oleh \`node scripts/design-parity.mjs\` (tidak bagian dari \`pnpm check\`). Skrip mengekstrak teks yang terlihat dan literal teks dari
\`docs/design/Main.dc.html\` dan \`Owner.dc.html\`, memecahnya pada placeholder \`{{...}}\`, lalu memeriksa apakah tiap potongan muncul
(tanpa membedakan spasi ganda) di \`apps/web/src\` atau \`packages/shared/src\` (kode dan tes). Potongan yang "hilang" belum tentu salah: bisa
berupa teks yang dirakit dari data, teks simulasi desain (mis. nama gerai contoh), atau teks yang memang berbeda. Laporan ini hanya
menandai; perbaikan teks dilakukan hanya bila jelas salah ketik.

`;
let totalAll = 0;
let missAll = 0;
const perFile = [];
for (const [file, title] of designs) {
  const html = readFileSync(join(root, "docs/design", file), "utf8");
  const items = extract(html);
  const uniq = new Map();
  for (const it of items) {
    const k = `${it.screen}\u0000${it.text}`;
    if (!uniq.has(k)) uniq.set(k, it);
  }
  const all = [...uniq.values()];
  const missing = all.filter((it) => !corpus.includes(it.text));
  const caseOnly = missing.filter((it) => corpusLower.includes(it.text.toLowerCase()));
  const real = missing.filter((it) => !corpusLower.includes(it.text.toLowerCase()));
  totalAll += all.length;
  missAll += real.length;
  perFile.push({ file, title, all: all.length, real, caseOnly });
}

report += `## Ringkasan\n\n| Berkas desain | Potongan teks | Ada di kode | Beda huruf besar/kecil saja | Tidak ditemukan |\n| --- | ---: | ---: | ---: | ---: |\n`;
for (const f of perFile) report += `| ${f.file} | ${f.all} | ${f.all - f.real.length - f.caseOnly.length} | ${f.caseOnly.length} | ${f.real.length} |\n`;
report += `\nTotal ${totalAll} potongan; ${missAll} tidak ditemukan.\n`;

for (const f of perFile) {
  report += `\n## ${f.title} (${f.file})\n`;
  const groups = new Map();
  for (const it of f.real) {
    if (!groups.has(it.screen)) groups.set(it.screen, []);
    groups.get(it.screen).push(it);
  }
  if (!groups.size) report += `\nSemua potongan teks ditemukan di kode.\n`;
  for (const [screen, list] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    report += `\n### Layar/blok: \`${screen}\` (${list.length})\n\n`;
    for (const it of list) report += `- [${it.kind}] ${it.text.replace(/\|/g, "\\|")}\n`;
  }
  if (f.caseOnly.length) {
    report += `\n### Hanya beda huruf besar/kecil (${f.caseOnly.length})\n\n`;
    for (const it of f.caseOnly) report += `- ${it.text.replace(/\|/g, "\\|")} (${it.screen})\n`;
  }
}
try {
  report += "\n" + readFileSync(join(root, "docs/design-parity-catatan.md"), "utf8");
} catch {
  /* catatan tangan opsional */
}
writeFileSync(join(root, "docs/DESIGN-PARITY.md"), report);
console.log(`DESIGN-PARITY.md ditulis: ${totalAll} potongan, ${missAll} tidak ditemukan.`);
console.log(`Dibaca ${files.length} berkas dari ${relative(root, join(root, "apps/web/src"))} dan packages/shared/src.`);
