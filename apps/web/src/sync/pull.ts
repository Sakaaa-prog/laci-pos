import { PULL_OVERLAP_MS, PULL_WINDOW_DAYS, PULLED_AUDIT_ACTIONS, type PullResponse } from "@laci/shared";
import type { AuditRow, LaciDB, TxRow, VoidRequestRow } from "../db/schema";
import type { Api } from "./api";
import { getDevice } from "./device";

const CURSOR = "pullCursor";
const MAX_PAGES = 20;

/**
 * Terapkan perubahan dari server ke data lokal, idempoten per ID (tarikan yang tumpang tindih aman). Aturan:
 * transaksi baru ditambahkan sebagai tersinkron; transaksi yang sudah ada hanya berubah menjadi void; keputusan void
 * hanya maju dari menunggu; shift lokal hanya ditutup (tidak pernah dibuka kembali); kas dan audit hanya ditambah.
 * Penjualan yang masih di outbox tidak tersentuh karena belum ada di server.
 */
export async function applyPull(db: LaciDB, r: PullResponse): Promise<void> {
  await db.transaction("rw", [db.transactions, db.voidRequests, db.shifts, db.cashMovements, db.audit], async () => {
    for (const t of r.transactions) {
      const cur = await db.transactions.get(t.id);
      if (!cur) {
        const row: TxRow = { ...t, sync: "synced" };
        await db.transactions.add(row);
      } else if (t.status === "void" && cur.status !== "void") {
        await db.transactions.update(t.id, { status: "void" });
      }
    }
    for (const v of r.voidRequests) {
      const cur = await db.voidRequests.get(v.id);
      if (cur && cur.status !== "pending") continue; // keputusan sudah final
      if (cur && v.status === "pending") continue;
      const row: VoidRequestRow = {
        id: v.id, transactionId: v.transactionId, reason: v.reason, requestedBy: v.requestedBy, requestedByName: v.requestedByName, requestedAt: v.requestedAt, status: v.status,
        ...(v.decidedBy ? { decidedBy: v.decidedBy } : {}), ...(v.decidedByName ? { decidedByName: v.decidedByName } : {}), ...(v.decidedAt != null ? { decidedAt: v.decidedAt } : {}),
      };
      await db.voidRequests.put(row);
    }
    for (const s of r.shifts) {
      const cur = await db.shifts.get(s.id);
      if (!cur) {
        await db.shifts.add({
          id: s.id, userId: s.userId, userName: s.userName, label: s.label, registerId: s.registerId, openedAt: s.openedAt, closedAt: s.closedAt, openingCash: s.openingCash,
          ...(s.countedCash != null ? { countedCash: s.countedCash } : {}), ...(s.expectedCash != null ? { expectedCash: s.expectedCash } : {}),
        });
      } else if (cur.closedAt == null && s.closedAt != null) {
        await db.shifts.update(s.id, { closedAt: s.closedAt, ...(s.countedCash != null ? { countedCash: s.countedCash } : {}), ...(s.expectedCash != null ? { expectedCash: s.expectedCash } : {}) });
      }
    }
    for (const c of r.cashMovements) if (!(await db.cashMovements.get(c.id))) await db.cashMovements.add(c);
    const known = new Set<string>(PULLED_AUDIT_ACTIONS);
    for (const a of r.audit) {
      if (!known.has(a.action) || (await db.audit.get(a.id))) continue;
      const row: AuditRow = { id: a.id, at: a.at, actorId: a.actorId ?? "", actorName: a.actorName, action: a.action as AuditRow["action"], meta: a.meta };
      await db.audit.add(row);
    }
  });
}

/** Pangkas transaksi tersinkron yang lebih tua dari 30 hari (beserta permintaan void-nya). */
export async function pruneOld(db: LaciDB, now = Date.now()): Promise<number> {
  const cutoff = now - PULL_WINDOW_DAYS * 86_400_000;
  const old = await db.transactions.where("createdAt").below(cutoff).filter((t) => t.sync === "synced").primaryKeys();
  if (!old.length) return 0;
  await db.transaction("rw", [db.transactions, db.voidRequests], async () => {
    await db.transactions.bulkDelete(old);
    await db.voidRequests.where("transactionId").anyOf(old).delete();
  });
  return old.length;
}

/**
 * Tarik perubahan gerai ini dari server sampai habis. Hanya perangkat laci. Kursor disimpan setelah semua halaman
 * berhasil diterapkan; tarikan berikutnya mundur `PULL_OVERLAP_MS` agar komit server yang terlambat tidak terlewat.
 */
export async function pullChanges(db: LaciDB, api: Api, now = Date.now()): Promise<"ok" | "skipped" | "error"> {
  const device = await getDevice(db);
  if (!device || device.kind !== "register") return "skipped";
  try {
    const saved = (await db.meta.get(CURSOR))?.value as number | undefined;
    let since = saved == null ? 0 : Math.max(0, saved - PULL_OVERLAP_MS);
    for (let page = 0; page < MAX_PAGES; page++) {
      const r = await api.pull(since);
      await applyPull(db, r);
      if (!r.more) {
        await db.meta.put({ key: CURSOR, value: r.cursor });
        await pruneOld(db, now);
        return "ok";
      }
      since = r.cursor;
    }
    return "ok"; // masih ada: lanjut pada putaran sinkron berikutnya (kursor belum disimpan, jadi mulai ulang dari yang lama)
  } catch {
    return "error";
  }
}
