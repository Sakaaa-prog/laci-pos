import { useState } from "react";
import type { UserSnapshot } from "@laci/shared";
import { db, type ShiftRow } from "../../db/schema";
import { useSession } from "../../app/session";
import { useToast } from "../../ui/Toast";
import { kickSync } from "../../sync/runner";
import { scheduleLabel } from "../login/auth";
import { openShift } from "./shift";

/** Layar Shift. Irisan 3: formulir "Buka shift". Ringkasan kas, tutup shift, dan daftar shift pemilik menyusul di irisan 7. */
export function ShiftScreen({ user, registerId, myShift, otherShift }: { user: UserSnapshot; registerId: string | null; myShift: ShiftRow | undefined; otherShift: ShiftRow | undefined }) {
  const { go } = useSession();
  const toast = useToast();
  const [modal, setModal] = useState("200000"); // nilai awal dari desain
  if (user.role !== "cashier" || myShift) return <div className="min-h-0 flex-1 overflow-auto p-6" />;
  const blocked = !!otherShift;
  return (
    <div className="flex min-h-0 flex-1 items-start gap-5 overflow-auto p-6">
      <section className="flex w-[480px] flex-col gap-3 rounded-xl border border-line bg-white p-6">
        <div className="font-display text-[22px] font-bold">Buka shift</div>
        <div className="text-sm text-muted">
          Kasir {user.name} · Jadwal {scheduleLabel(user)}. Hitung kas awal di laci sebelum membuka shift.
        </div>
        {blocked && (
          <div className="rounded-[10px] bg-warn-soft px-3.5 py-3 text-sm font-semibold text-warn">
            Shift {otherShift.userName} masih berjalan. Satu laci hanya dapat memiliki satu shift aktif; shift sebelumnya harus ditutup lebih dulu.
          </div>
        )}
        <label htmlFor="modal" className="text-sm font-semibold">
          Modal awal laci
        </label>
        <input
          id="modal"
          inputMode="numeric"
          placeholder="Jumlah (Rp)"
          value={modal}
          onChange={(e) => setModal(e.target.value.replace(/\D/g, ""))}
          className="box-border h-[52px] rounded-[10px] border border-control px-4 text-xl text-ink"
        />
        <button
          disabled={blocked || modal === "" || !registerId}
          onClick={async () => {
            await openShift(db, user, registerId!, parseInt(modal, 10) || 0);
            kickSync();
            go("jual");
            toast("Shift dibuka. Selamat bertugas.");
          }}
          className="h-[52px] rounded-xl bg-accent font-bold text-white"
        >
          Buka shift
        </button>
      </section>
    </div>
  );
}
