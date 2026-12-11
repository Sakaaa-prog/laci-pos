import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { TxRow } from "../db/schema";
import { encodeEscPos } from "./escpos";
import { COLS_58, COLS_80, receiptLines, receiptPlain, whatsappUrl, wrapText } from "./receiptText";

/**
 * Tes golden struk (tugas 6): keluaran teks (struk digital/WhatsApp) dan byte ESC/POS dibandingkan dengan berkas di `golden/`.
 * Berkas golden dibuat sekali dengan `UPDATE_GOLDEN=1 pnpm --filter @laci/web exec vitest run src/printing/golden.test.ts`
 * dan ditinjau manual; perubahan tak sengaja pada tata letak struk akan membuat tes ini gagal.
 */
const DIR = join(import.meta.dirname, "golden");
function golden(name: string, actual: string) {
  const file = join(DIR, name);
  if (process.env.UPDATE_GOLDEN || !existsSync(file)) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(file, actual);
    return;
  }
  expect(actual).toBe(readFileSync(file, "utf8"));
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join(" ").replace(/(.{48}) /g, "$1\n") + "\n";

const AT = Date.parse("2026-12-11T06:52:00Z"); // 14:52 WITA
const TZ = "Asia/Makassar";
const it_ = (n: number, name: string, qty: number, unitPrice: number) => ({ id: `i${n}`, name, qty, unitPrice, lineTotal: qty * unitPrice });
const base = { id: "t", receiptNo: 1031, cashierName: "Dimas Pratama", createdAt: AT, status: "completed", method: "tunai", reference: null as string | null, total: 0, items: [] as ReturnType<typeof it_>[] };
const mk = (over: Partial<typeof base> & { items: ReturnType<typeof it_>[] }): TxRow => ({ ...base, ...over, total: over.total ?? over.items.reduce((a, i) => a + i.lineTotal, 0) }) as unknown as TxRow;

const sederhana = mk({ method: "debit", reference: "4821", items: [it_(1, "Kopi Susu", 2, 26_000), it_(2, "Air Mineral", 1, 1_000)] });
const panjang = mk({ items: [it_(1, "Nasi Goreng Kampung Spesial Pedas Dengan Telur Mata Sapi dan Kerupuk Udang", 1, 38_000), it_(2, "Superkalifragilistikekspialidosiusuperpanjangtanpaspasi", 3, 12_500)] });
const indonesia = mk({ method: "transfer", reference: "TRF/2026/Ñandú-ä", items: [it_(1, "Es Kopi Susu Gula Aren – Besar", 2, 26_000), it_(2, "Café Latté (oat) ½ porsi", 1, 31_000), it_(3, "Pisang Goreng · Keju & Cokelat", 4, 15_000), it_(4, "Kopi “Pelita” 100% arabika", 1, 45_000)] });
const void_ = mk({ status: "void", items: [it_(1, "Es Teh Manis", 3, 8_000)] });
const ribuan = mk({ items: Array.from({ length: 1500 }, (_, i) => it_(i, `Produk ${i + 1}`, (i % 5) + 1, 1_000 + (i % 7) * 500)) });
const triliun = mk({ items: [it_(1, "Paket Katering", 1, 1_234_567_890)] });

const NAMA = "Kedai Pelita";
const cases: [string, TxRow, string][] = [
  ["sederhana", sederhana, "#1031"],
  ["nama-panjang", panjang, "L2-#1031"],
  ["karakter-indonesia", indonesia, "#1031"],
  ["void", void_, "#1031"],
  ["angka-besar", triliun, "#1031"],
];

describe("struk golden: teks per lebar kertas", () => {
  for (const [name, t, label] of cases) {
    for (const [cols, w] of [[COLS_58, "58"], [COLS_80, "80"]] as const) {
      it(`${name} ${w} mm`, () => {
        const lines = receiptLines(t, label, name === "nama-panjang" ? "Kedai Kopi Pelita Nusantara Cabang Tamalanrea Makassar" : NAMA, TZ, cols);
        const text = receiptPlain(lines);
        for (const row of text.split("\n")) expect(row.length, row).toBeLessThanOrEqual(cols);
        expect(text).toContain("TOTAL");
        golden(`${name}-${w}.txt`, text + "\n");
      });
    }
  }
});

describe("struk golden: byte ESC/POS", () => {
  it("struk sederhana 58 mm (heksadesimal)", () => {
    golden("sederhana-58.escpos.hex", hex(encodeEscPos(receiptLines(sederhana, "#1031", NAMA, TZ, COLS_58))));
  });
  it("struk sederhana 80 mm (heksadesimal)", () => {
    golden("sederhana-80.escpos.hex", hex(encodeEscPos(receiptLines(sederhana, "#1031", NAMA, TZ, COLS_80))));
  });
  it("karakter Indonesia: semua byte ASCII yang dapat dicetak, tanpa karakter kontrol selain perintah ESC/POS", () => {
    const b = encodeEscPos(receiptLines(indonesia, "#1031", NAMA, TZ, COLS_58));
    const isi = new TextDecoder().decode(b);
    expect(isi).toContain("Cafe Latte (oat) ? porsi"); // ½ tidak punya padanan ASCII: satu "?"
    expect(isi).toContain("Pisang Goreng - Keju & Cokelat");
    expect(isi).toContain('Kopi "Pelita" 100% arabika');
    expect(isi).toContain("Es Kopi Susu Gula Aren - Besar");
    expect([...b].every((x) => x < 0x80)).toBe(true);
  });
  it("struk void memuat cap *** VOID *** tebal dan rata tengah", () => {
    const b = [...encodeEscPos(receiptLines(void_, "#1031", NAMA, TZ, COLS_58))];
    const text = new TextDecoder().decode(Uint8Array.from(b));
    expect(text).toContain("*** VOID ***");
    const at = text.indexOf("*** VOID ***");
    // sebelum teks: ESC a 1 (tengah) lalu ESC E 1 (tebal)
    expect(b.slice(at - 6, at)).toEqual([0x1b, 0x61, 1, 0x1b, 0x45, 1]);
  });
  it("ribuan item: struk tetap utuh, tiap baris ≤ lebar, ukuran dan waktu wajar, urutan terjaga", () => {
    const t0 = performance.now();
    const lines = receiptLines(ribuan, "#1031", NAMA, TZ, COLS_58);
    const data = encodeEscPos(lines);
    const ms = performance.now() - t0;
    const text = receiptPlain(lines);
    expect(text.match(/^Produk \d+$/gm)).toHaveLength(1500);
    expect(text.indexOf("Produk 1\n")).toBeLessThan(text.indexOf("Produk 1500\n"));
    for (const row of text.split("\n")) expect(row.length).toBeLessThanOrEqual(COLS_58);
    expect([...data.slice(0, 2)]).toEqual([0x1b, 0x40]);
    expect([...data.slice(-3)]).toEqual([0x1d, 0x56, 0x00]);
    expect(data.length).toBeLessThan(200_000);
    expect(ms).toBeLessThan(2000);
    const total = ribuan.items.reduce((a, i) => a + i.lineTotal, 0);
    expect(text).toContain(`Rp${String(total).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`);
  });
});

describe("struk digital (WhatsApp)", () => {
  it("tautan wa.me memuat teks struk yang bisa dibaca kembali, termasuk karakter Indonesia", () => {
    const text = receiptPlain(receiptLines(indonesia, "#1031", NAMA, TZ, COLS_58));
    const url = whatsappUrl(text);
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url.slice("https://wa.me/?text=".length))).toBe(text);
    expect(url).not.toMatch(/[\n ]/);
  });
  it("golden teks struk digital", () => {
    golden("digital-sederhana.txt", receiptPlain(receiptLines(sederhana, "#1031", NAMA, TZ, COLS_58)) + "\n");
  });
});

describe("pembungkus teks", () => {
  it("tidak memotong kata pendek, memecah kata sangat panjang, dan tidak pernah melebihi lebar", () => {
    expect(wrapText("Kopi Susu", 32)).toEqual(["Kopi Susu"]);
    expect(wrapText("a b c d e f", 5)).toEqual(["a b c", "d e f"]);
    expect(wrapText("x".repeat(70), 32).map((r) => r.length)).toEqual([32, 32, 6]);
    let a = 7;
    const rnd = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 500; i++) {
      const s = Array.from({ length: Math.floor(rnd() * 30) }, () => "x".repeat(1 + Math.floor(rnd() * 40))).join(" ");
      const rows = wrapText(s, 32);
      for (const r of rows) expect(r.length).toBeLessThanOrEqual(32);
      expect(rows.join("").replace(/ /g, "")).toBe(s.replace(/ /g, "")); // tidak ada huruf hilang
    }
  });
});
