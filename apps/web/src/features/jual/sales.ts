import { cartTotals } from "@laci/shared";
import type { LaciDB, ShiftRow, TxRow } from "../../db/schema";
import { enqueue } from "../../sync/outbox";
import type { CartLine } from "./cart";

export interface NewSale {
  shift: ShiftRow;
  cashier: { id: string; name: string };
  cart: CartLine[];
  discountPercent: number;
  payment: { method: TxRow["method"]; tendered: number | null; reference: string | null };
  now?: number;
}

/**
 * Simpan penjualan di perangkat dan antrekan `sale.create` dalam satu transaksi IndexedDB.
 * Nomor struk berasal dari penghitung per laci. Tidak membutuhkan jaringan.
 */
export async function createSale(db: LaciDB, s: NewSale): Promise<TxRow> {
  const t = cartTotals(s.cart.map((l) => ({ unitPrice: l.unit, qty: l.qty })), s.discountPercent);
  const createdAt = s.now ?? Date.now();
  return db.transaction("rw", [db.meta, db.transactions, db.outbox], async () => {
    const receiptNo = (((await db.meta.get("receiptCounter"))?.value as number | undefined) ?? 0) + 1;
    await db.meta.put({ key: "receiptCounter", value: receiptNo });
    const tx: TxRow = {
      id: crypto.randomUUID(),
      shiftId: s.shift.id,
      registerId: s.shift.registerId,
      receiptNo,
      cashierId: s.cashier.id,
      cashierName: s.cashier.name,
      createdAt,
      discountPercent: s.discountPercent,
      ...t,
      status: "completed",
      method: s.payment.method,
      reference: s.payment.reference,
      tendered: s.payment.tendered,
      sync: "pending",
      items: s.cart.map((l) => ({
        id: crypto.randomUUID(),
        productId: l.productId,
        name: l.name,
        detail: l.detail,
        unitPrice: l.unit,
        qty: l.qty,
        lineTotal: l.unit * l.qty,
        modifiers: l.modifiers,
      })),
    };
    await db.transactions.add(tx);
    await enqueue(db, "sale.create", {
      id: tx.id, shiftId: tx.shiftId, registerId: tx.registerId, receiptNo, cashierId: tx.cashierId, cashierName: tx.cashierName, createdAt,
      discountPercent: tx.discountPercent, subtotal: tx.subtotal, discount: tx.discount, total: tx.total, items: tx.items,
      payment: { method: tx.method, amount: tx.total, tendered: tx.tendered, reference: tx.reference, confirmedBy: tx.method === "qris" ? { id: s.cashier.id, name: s.cashier.name } : null },
    });
    return tx;
  });
}

/** "#1031", dengan awalan laci ("L2-#1031") hanya bila outlet punya lebih dari satu laci. */
export const receiptLabel = (receiptNo: number, registerCode: string, registerCount: number) => (registerCount > 1 ? `${registerCode}-#${receiptNo}` : `#${receiptNo}`);

/** Teks baru di luar desain (menunggu persetujuan, ARCHITECTURE 9.3 #15): penjualan gagal disimpan di perangkat. */
export const SALE_STORAGE_FULL = "Penyimpanan perangkat penuh. Penjualan belum tersimpan. Kosongkan ruang di tablet, lalu coba lagi.";
export const SALE_NOT_SAVED = "Penjualan belum tersimpan. Coba lagi.";

/** Galat kuota IndexedDB (nama berbeda antar peramban; Dexie membungkusnya sebagai inner). */
export function isStorageFull(e: unknown): boolean {
  const x = e as { name?: string; inner?: unknown } | null;
  return x?.name === "QuotaExceededError" || /quota/i.test(x?.name ?? "") || (x?.inner !== undefined && isStorageFull(x.inner));
}
