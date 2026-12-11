import Dexie, { type Table } from "dexie";
import type { AuditAction, AuditMeta, SaleItem, Snapshot, UserSnapshot } from "@laci/shared";

export interface MetaRow {
  key: string;
  value: unknown;
}
export interface AuditRow {
  id: string;
  /** Waktu kejadian (ms epoch, jam perangkat). */
  at: number;
  actorId: string;
  actorName: string;
  action: AuditAction;
  meta: AuditMeta;
}
export interface ShiftRow {
  id: string;
  userId: string;
  userName: string;
  /** Kata pertama jadwal ("Pagi"/"Siang") untuk bilah atas. */
  label: string | null;
  registerId: string;
  openedAt: number;
  closedAt: number | null;
  openingCash: number;
  /** Diisi saat shift ditutup: kas fisik dan saldo seharusnya. */
  countedCash?: number;
  expectedCash?: number;
}
export interface CashMovementRow {
  id: string;
  shiftId: string;
  direction: "in" | "out";
  amount: number;
  note: string;
  at: number;
}
export type SyncState = "pending" | "synced" | "rejected";
export interface TxRow {
  id: string;
  shiftId: string;
  registerId: string;
  receiptNo: number;
  cashierId: string;
  cashierName: string;
  createdAt: number;
  discountPercent: number;
  subtotal: number;
  discount: number;
  total: number;
  status: "completed" | "void";
  method: "tunai" | "qris" | "debit" | "transfer";
  reference: string | null;
  tendered: number | null;
  items: SaleItem[];
  sync: SyncState;
}
export interface VoidRequestRow {
  id: string;
  transactionId: string;
  reason: string;
  requestedBy: string;
  requestedByName: string;
  requestedAt: number;
  status: "pending" | "approved" | "rejected";
  decidedBy?: string;
  decidedByName?: string;
  decidedAt?: number;
}
export interface OutboxRow {
  /** Nomor urut perangkat (auto-increment, tidak dipakai ulang). */
  seq?: number;
  id: string;
  type: string;
  payload: unknown;
  clientTs: number;
  schemaVersion: number;
}
export interface RejectedRow {
  mutationId: string;
  type: string;
  reason: string;
  payload: unknown;
  at: number;
}
export interface PinState {
  userId: string;
  failed: number;
  lockedUntil: number | null;
  lockedAt: number | null;
}
export type CategoryRow = Snapshot["categories"][number];
export type ProductRow = Snapshot["products"][number];
export type ModifierGroupRow = Snapshot["modifierGroups"][number];
export type ModifierOptionRow = Snapshot["modifierOptions"][number];
export type ProductModifierGroupRow = Snapshot["productModifierGroups"][number];

/** Basis data lokal perangkat. Master data dibaca dari server (snapshot); data transaksi menyusul pada irisan berikutnya. */
export class LaciDB extends Dexie {
  meta!: Table<MetaRow, string>;
  users!: Table<UserSnapshot, string>;
  categories!: Table<CategoryRow, string>;
  products!: Table<ProductRow, string>;
  modifierGroups!: Table<ModifierGroupRow, string>;
  modifierOptions!: Table<ModifierOptionRow, string>;
  productModifierGroups!: Table<ProductModifierGroupRow, [string, string]>;
  audit!: Table<AuditRow, string>;
  pinState!: Table<PinState, string>;
  shifts!: Table<ShiftRow, string>;
  transactions!: Table<TxRow, string>;
  outbox!: Table<OutboxRow, number>;
  rejected!: Table<RejectedRow, string>;
  cashMovements!: Table<CashMovementRow, string>;
  voidRequests!: Table<VoidRequestRow, string>;

  constructor(name = "laci") {
    super(name);
    this.version(1).stores({
      meta: "key",
      users: "id",
      categories: "id, sort",
      products: "id, categoryId, sort, barcode",
      modifierGroups: "id, sort",
      modifierOptions: "id, groupId",
      productModifierGroups: "[productId+groupId], productId",
    });
    this.version(2).stores({ audit: "id, at", pinState: "userId" });
    this.version(3).stores({ shifts: "id, userId, closedAt", transactions: "id, shiftId, createdAt, receiptNo, sync", outbox: "++seq", rejected: "mutationId" });
    this.version(4).stores({ cashMovements: "id, shiftId" });
    this.version(5).stores({ voidRequests: "id, transactionId, status" });
  }
}

export const db = new LaciDB();
