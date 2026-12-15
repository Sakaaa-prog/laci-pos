import { describe, expect, it } from "vitest";
import type { TxRow } from "../db/schema";
import { printReceipt, printReceiptWithFallback, shareReceiptWhatsapp } from "./actions";
import { browserPrint, buildPrintRoot, printCss } from "./browserPrint";
import { encodeEscPos } from "./escpos";
import { COLS, COLS_80, receiptLines, receiptPlain, whatsappUrl } from "./receiptText";
import { FakeTransport } from "./transport";

const tx = {
  id: "t", receiptNo: 1031, cashierName: "Dimas Pratama", createdAt: Date.parse("2026-12-11T06:52:00Z"), total: 53000, method: "debit", reference: "4821", status: "completed",
  items: [
    { id: "a", name: "Kopi Susu", qty: 2, unitPrice: 26000, lineTotal: 52000 },
    { id: "b", name: "Air Mineral", qty: 1, unitPrice: 1000, lineTotal: 1000 },
  ],
} as unknown as TxRow;
const ctx = { tx, label: "#1031", tenantName: "Kedai Pelita", timeZone: "Asia/Makassar" };

describe("teks struk", () => {
  it("memuat bagian struk desain dan tidak melebihi 32 kolom", () => {
    const lines = receiptLines(tx, "#1031", "Kedai Pelita", "Asia/Makassar");
    const text = receiptPlain(lines);
    expect(text).toContain("KEDAI PELITA");
    expect(text).toContain("#1031");
    expect(text).toContain("11/12/2026 14:52");
    expect(text).toContain("Kasir: Dimas Pratama");
    expect(text).toContain("2 x Rp26.000");
    expect(text).toContain("TOTAL");
    expect(text).toContain("Rp53.000");
    expect(text).toContain("DEBIT");
    expect(text).toContain("Ref: 4821");
    expect(text).toContain("Terima kasih");
    expect(text).not.toContain("VOID");
    for (const l of lines) for (const row of l.text.split("\n")) expect(row.length).toBeLessThanOrEqual(COLS);
  });
  it("transaksi void diberi cap VOID", () => {
    expect(receiptPlain(receiptLines({ ...tx, status: "void" }, "#1031", "Kedai Pelita", "UTC"))).toContain("*** VOID ***");
  });
});

describe("ESC/POS", () => {
  it("diawali inisialisasi, diakhiri potong kertas, dan hanya berisi ASCII", () => {
    const b = encodeEscPos(receiptLines(tx, "#1031", "Kedai Pelita", "UTC"));
    expect([...b.slice(0, 2)]).toEqual([0x1b, 0x40]);
    expect([...b.slice(-3)]).toEqual([0x1d, 0x56, 0x00]);
    expect(new TextDecoder().decode(b)).toContain("KEDAI PELITA");
  });
  it("mengganti karakter non-ASCII", () => {
    const b = encodeEscPos([{ text: "2× Kopi é" }]);
    expect(new TextDecoder().decode(b)).toContain("2x Kopi e"); // huruf beraksen diubah ke huruf dasar
  });
});

describe("aksi cetak dan WhatsApp", () => {
  it("cetak berhasil mengirim byte ke transport", async () => {
    const t = new FakeTransport();
    expect(await printReceipt(ctx, t)).toBe(true);
    expect(t.jobs).toHaveLength(1);
  });
  it("kegagalan printer dilaporkan sebagai false, tidak melempar", async () => {
    expect(await printReceipt(ctx, new FakeTransport(new Error("putus")))).toBe(false);
  });
  it("WhatsApp memakai wa.me dengan teks struk ter-encode", () => {
    let opened = "";
    shareReceiptWhatsapp(ctx, (u) => (opened = u));
    expect(opened.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(opened.slice("https://wa.me/?text=".length))).toContain("TOTAL");
    expect(whatsappUrl("a b")).toBe("https://wa.me/?text=a%20b");
  });
});

describe("struk 80 mm, baris panjang, bagian opsional", () => {
  const long = { ...tx, items: [{ id: "x", name: "Es Kopi Susu Gula Aren Karamel Extra Shot Large Dingin", qty: 12, unitPrice: 26000, lineTotal: 312000 }], total: 312000, reference: undefined } as unknown as TxRow;
  it("80 mm memakai 48 kolom dan tidak ada baris melebihi lebarnya", () => {
    const lines = receiptLines(long, "#1", "Kedai Pelita Nusantara Jaya Makmur Sentosa Abadi Selalu", "UTC", COLS_80, { address: "Jl. Panjang Sekali Nomor 123 Kelurahan Contoh Kecamatan Contoh Kota Makassar", phone: "0411 123456", footer: "Terima kasih sudah mampir, sampai jumpa lagi di kedai kami" });
    for (const l of lines) for (const r of l.text.split("\n")) expect(r.length).toBeLessThanOrEqual(COLS_80);
    expect(receiptPlain(lines)).toContain("Telp 0411 123456");
    expect(lines.some((l) => l.text.length > 32)).toBe(true);
  });
  it("kata tunggal yang lebih panjang dari lebar dipotong, tidak hilang", () => {
    const rows = receiptLines({ ...tx, items: [{ id: "x", name: "A".repeat(70), qty: 1, unitPrice: 1000, lineTotal: 1000 }] } as unknown as TxRow, "#1", "K", "UTC", 32).map((l) => l.text);
    expect(rows.filter((r) => /^A+$/.test(r)).join("").length).toBe(70);
  });
  it("alamat, telepon, dan penutup kosong disembunyikan", () => {
    const text = receiptPlain(receiptLines(tx, "#1031", "Kedai", "UTC", COLS, { address: "", phone: "", footer: "" }));
    expect(text).not.toContain("Telp");
    expect(text).not.toContain("Terima kasih");
    expect(text.split("\n")[1]).toMatch(/^-+$/);
  });
  it("tunai tanpa referensi tidak memuat baris Ref", () => {
    const text = receiptPlain(receiptLines({ ...tx, method: "tunai", reference: undefined } as unknown as TxRow, "#1", "K", "UTC"));
    expect(text).toContain("TUNAI");
    expect(text).not.toContain("Ref:");
  });
  it("transfer memuat metode dan referensi", () => {
    const text = receiptPlain(receiptLines({ ...tx, method: "transfer", reference: "TRF-998" } as unknown as TxRow, "#1", "K", "UTC", COLS_80));
    expect(text).toContain("TRANSFER");
    expect(text).toContain("Ref: TRF-998");
  });
});

describe("cetak lewat peramban", () => {
  const lines = receiptLines(tx, "#1031", "Kedai <b>Pelita</b>", "UTC");
  it("CSS: lebar kertas 58 dan 80 mm, tanpa margin halaman, hanya struk yang tampil", () => {
    expect(printCss(COLS)).toContain("@page{size:58mm auto;margin:0}");
    expect(printCss(COLS_80)).toContain("@page{size:80mm auto;margin:0}");
    expect(printCss(COLS)).toContain("body>*:not(#laci-print-root){display:none!important}");
    expect(printCss(COLS)).toContain("monospace");
  });
  it("simpul struk memakai teks biasa (tanpa markup) dan memusatkan judul", () => {
    const root = buildPrintRoot(lines, COLS);
    expect(root.querySelector("b")).toBeNull();
    expect(root.textContent).toContain("KEDAI <B>PELITA</B>");
    expect((root.firstElementChild as HTMLElement).style.textAlign).toBe("center");
    for (const el of root.children) for (const r of (el.textContent ?? "").split("\n")) expect(r.length).toBeLessThanOrEqual(COLS);
  });
  it("browserPrint menyisipkan, memanggil print, lalu membersihkan setelah afterprint", () => {
    let called = 0;
    const w = Object.assign(Object.create(window) as Window, { print: () => called++ });
    Object.defineProperty(w, "document", { value: document });
    w.addEventListener = window.addEventListener.bind(window);
    w.removeEventListener = window.removeEventListener.bind(window);
    browserPrint(lines, COLS, w);
    expect(called).toBe(1);
    expect(document.getElementById("laci-print-root")).not.toBeNull();
    window.dispatchEvent(new Event("afterprint"));
    expect(document.getElementById("laci-print-root")).toBeNull();
    expect(document.getElementById("laci-print-style")).toBeNull();
  });
  it("printReceiptWithFallback: BLE gagal membuka dialog cetak peramban", async () => {
    const orig = window.print;
    let n = 0;
    window.print = () => void n++;
    expect(await printReceiptWithFallback(ctx, new FakeTransport(new Error("x")))).toBe("browser");
    expect(n).toBe(1);
    window.dispatchEvent(new Event("afterprint"));
    expect(await printReceiptWithFallback(ctx, new FakeTransport())).toBe("bluetooth");
    window.print = orig;
  });
});
