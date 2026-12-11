import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashPin, randomSalt, type UserSnapshot } from "@laci/shared";
import { LaciDB, type TxRow } from "../../db/schema";

const kickSync = vi.fn();
vi.mock("../../sync/runner", () => ({ kickSync: () => kickSync() }));
const { requestVoid } = await import("./void");

let db: LaciDB;
let dimas: UserSnapshot;
let tx: TxRow;

beforeEach(async () => {
  kickSync.mockClear();
  db = new LaciDB(`uji-${Math.random()}`);
  const salt = randomSalt();
  dimas = { id: crypto.randomUUID(), name: "Dimas Pratama", role: "cashier", pinSalt: salt, pinHash: await hashPin("1111", salt), active: true, pinUnlockedAt: null, schedule: null };
  tx = { id: crypto.randomUUID(), status: "completed", total: 8000 } as TxRow;
  await db.transactions.put(tx);
});

describe("ajukan void", () => {
  it("setelah terkirim ke antrean, sinkronisasi dipicu segera (bukan menunggu timer 15 detik)", async () => {
    expect(await requestVoid(db, dimas, tx, "#1", "Salah input", "1111")).toBe("sent");
    expect(await db.outbox.count()).toBeGreaterThanOrEqual(1);
    expect(kickSync).toHaveBeenCalledTimes(1);
  });

  it("PIN salah, tanpa alasan, atau permintaan ganda tidak memicu sinkronisasi", async () => {
    expect(await requestVoid(db, dimas, tx, "#1", "Salah input", "0000")).toBe("bad_pin");
    expect(await requestVoid(db, dimas, tx, "#1", "  ", "1111")).toBe("no_reason");
    expect(kickSync).not.toHaveBeenCalled();
    await requestVoid(db, dimas, tx, "#1", "Salah input", "1111");
    kickSync.mockClear();
    expect(await requestVoid(db, dimas, tx, "#1", "Salah input", "1111")).toBe("duplicate");
    expect(kickSync).not.toHaveBeenCalled();
  });
});
