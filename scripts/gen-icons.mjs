// Membuat ikon PWA polos (huruf L di atas warna tinta) tanpa dependensi gambar.
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const bg = [0x1b, 0x24, 0x21], fg = [0x8f, 0xe0, 0xbf];
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const x0 = Math.round(size * 0.32), x1 = Math.round(size * 0.46), y0 = Math.round(size * 0.24), y1 = Math.round(size * 0.74), x2 = Math.round(size * 0.68), y2 = Math.round(size * 0.6);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const inL = (x >= x0 && x < x1 && y >= y0 && y < y1) || (x >= x0 && x < x2 && y >= y2 && y < y1);
      const c = inL ? fg : bg;
      raw.set(c, y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
for (const s of [192, 512]) writeFileSync(new URL(`../apps/web/public/icon-${s}.png`, import.meta.url), png(s));
console.log("Ikon dibuat.");
