import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { TxRow } from "../../db/schema";
import { ItemsCell, voidTag } from "./ItemsCell";

const NAMES = ["Kopi Susu", "Americano", "Latte", "Cappuccino", "Matcha Latte", "Teh Tarik", "Es Teh Manis", "Roti Bakar Cokelat", "Nasi Goreng", "Kentang Goreng"];
const items = NAMES.map((name, i) => ({ id: `i${i}`, productId: null, name, detail: "", unitPrice: 10_000, qty: i + 1, lineTotal: 10_000 * (i + 1), modifiers: [] }));
const tx = (over: Partial<TxRow> = {}): TxRow => ({ id: "t", shiftId: "s", registerId: "r", receiptNo: 1, cashierId: "c", cashierName: "C", createdAt: 0, discountPercent: 0, subtotal: 0, discount: 0, total: 0, status: "completed", method: "tunai", reference: null, tendered: null, items, sync: "synced", ...over });
const FULL = NAMES.map((n, i) => `${i + 1}× ${n}`).join(", ");
const LONG = "Pelanggan membatalkan pesanan karena salah memasukkan menu dan meminta pengembalian dana penuh " + "sangatpanjangtanpaspasi".repeat(6);

afterEach(cleanup);

describe("kolom Item di Riwayat", () => {
  it("pesanan 10 item dan alasan panjang: teks utuh, tidak dipotong, tag di baris sendiri", () => {
    render(<ItemsCell tx={tx()} pendingReason={LONG} />);
    const text = screen.getByTestId("items-text");
    const tag = screen.getByTestId("void-tag");
    expect(text.textContent).toBe(FULL);
    expect(tag.textContent).toBe(`Void menunggu persetujuan · Alasan: ${LONG}`);
    expect(text).not.toBe(tag);
    expect(tag.nextElementSibling).toBe(text); // tag di atas item, elemen berbeda
    for (const el of [screen.getByTestId("items-cell"), text, tag]) {
      expect(el.className).not.toMatch(/truncate|whitespace-nowrap|text-ellipsis|overflow-hidden|line-clamp/);
      expect(el.className + el.getAttribute("style")).not.toMatch(/nowrap/);
    }
    expect(text.className).toContain("[overflow-wrap:anywhere]");
    expect(tag.className).toContain("[overflow-wrap:anywhere]");
    expect(screen.getByTestId("items-cell").className).toContain("min-w-0");
  });

  it("void disetujui memakai warna merah, menunggu memakai cokelat, transaksi biasa tanpa tag", () => {
    expect(voidTag({ status: "void" }, null)).toEqual({ text: "Void disetujui", color: "#A3231B" });
    expect(voidTag({ status: "completed" }, "Salah input")).toEqual({ text: "Void menunggu persetujuan · Alasan: Salah input", color: "#7A4300" });
    expect(voidTag({ status: "completed" }, null)).toBeNull();
    render(<ItemsCell tx={tx({ status: "void" })} pendingReason={null} />);
    expect(screen.getByTestId("void-tag").textContent).toBe("Void disetujui");
    expect(screen.getByTestId("items-text").textContent).toBe(FULL);
  });

  it("tanpa void tidak ada elemen tag", () => {
    render(<ItemsCell tx={tx()} pendingReason={null} />);
    expect(screen.queryByTestId("void-tag")).toBeNull();
  });
});
