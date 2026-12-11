import Dexie, { type Table } from "dexie";
import type { AuditAction, AuditMeta, Snapshot, UserSnapshot } from "@laci/shared";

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
  }
}

export const db = new LaciDB();
