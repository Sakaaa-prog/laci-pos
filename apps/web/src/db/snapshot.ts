import type { Snapshot } from "@laci/shared";
import { setClockOffset } from "../features/login/clock";
import type { LaciDB } from "./schema";

/** Ganti seluruh master data lokal dengan snapshot server dalam satu transaksi (semua atau tidak sama sekali). */
export async function applySnapshot(db: LaciDB, s: Snapshot): Promise<void> {
  if (s.serverNow != null) setClockOffset(s.serverNow - Date.now());
  await db.transaction("rw", [db.meta, db.users, db.categories, db.products, db.modifierGroups, db.modifierOptions, db.productModifierGroups], async () => {
    const counter = Math.max(((await db.meta.get("receiptCounter"))?.value as number | undefined) ?? 0, s.register?.lastReceiptNo ?? 0);
    await Promise.all([db.users.clear(), db.categories.clear(), db.products.clear(), db.modifierGroups.clear(), db.modifierOptions.clear(), db.productModifierGroups.clear()]);
    await db.users.bulkPut(s.users);
    await db.categories.bulkPut(s.categories);
    await db.products.bulkPut(s.products);
    await db.modifierGroups.bulkPut(s.modifierGroups);
    await db.modifierOptions.bulkPut(s.modifierOptions);
    await db.productModifierGroups.bulkPut(s.productModifierGroups);
    await db.meta.bulkPut([
      { key: "tenant", value: s.tenant },
      { key: "outlet", value: s.outlet },
      { key: "register", value: s.register },
      { key: "cursor", value: s.cursor },
      { key: "snapshotAt", value: Date.now() },
      ...(s.settings ? [{ key: "settings", value: s.settings }] : []),
      { key: "receiptCounter", value: counter },
    ]);
  });
}
