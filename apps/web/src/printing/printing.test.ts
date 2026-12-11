import { describe, expect, it } from "vitest";
import type { TxRow } from "../db/schema";
import { printReceipt, shareReceiptWhatsapp } from "./actions";
import { encodeEscPos } from "./escpos";
import { COLS, receiptLines, receiptPlain, whatsappUrl } from "./receiptText";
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
