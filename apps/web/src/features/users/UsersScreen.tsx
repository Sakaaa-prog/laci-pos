import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { USER_TEXT, userErrorText, type ScheduleKind, type UserSnapshot } from "@laci/shared";
import { db } from "../../db/schema";
import { apiFor, refreshSnapshot } from "../../sync/device";
import { ApiError } from "../../sync/api";
import { useToast } from "../../ui/Toast";
import { useNow } from "../../ui/useNow";
import { digits4, formFromUser, hhmm, NEW_USER, rowViews, toRequest, validateUserForm, type UserForm } from "./users";

const NO_USERS: UserSnapshot[] = [];
const NO_PIN: never[] = [];
const chip = (on: boolean) => (on ? "border-accent bg-accent-soft text-accent-ink" : "border-control bg-white text-ink");
const SCHEDS: [string, ScheduleKind][] = [["Pagi 07:00–15:00", "pagi"], ["Siang 15:00–23:00", "siang"], ["Atur sendiri", "khusus"]];

/** Kelola pengguna (Main.dc.html, layar Pengguna): hanya pemilik. Menyimpan hanya bisa online; daftar dibaca dari data lokal hasil sinkronisasi. */
export function UsersScreen({ user }: { user: UserSnapshot }) {
  const toast = useToast();
  const now = useNow(1000).getTime();
  const users = useLiveQuery(() => db.users.toArray(), [], NO_USERS);
  const pins = useLiveQuery(() => db.pinState.toArray(), [], NO_PIN);
  const shifts = useLiveQuery(() => db.shifts.filter((s) => s.closedAt == null).toArray(), [], []);
  const [form, setForm] = useState<UserForm | null>(null);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  const sorted = useMemo(() => [...users].sort((a, b) => Number(a.role === "owner") - Number(b.role === "owner") || a.name.localeCompare(b.name)), [users]);
  const openIds = useMemo(() => new Set(shifts.map((s) => s.userId)), [shifts]);
  const rows = rowViews(sorted, new Map(pins.map((p) => [p.userId, p])), openIds, now);

  const patch = (p: Partial<UserForm>) => {
    setForm((f) => (f ? { ...f, ...p } : f));
    setErr("");
  };
  const close = () => {
    setForm(null);
    setErr("");
  };
  // Aksesibilitas: tombol Escape menutup formulir (sama dengan ketukan di area gelap).
  const open = !!form;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const save = async () => {
    if (!form || saving) return;
    const problem = validateUserForm(form, users, !!form.id && openIds.has(form.id));
    if (problem) return setErr(problem);
    setSaving(true);
    try {
      const api = apiFor(db);
      const res = form.id ? await api.userUpdate(form.id, toRequest(form)) : await api.userCreate(toRequest(form));
      await db.transaction("rw", [db.users, db.audit], async () => {
        await db.users.put(res.user);
        await db.audit.put({ id: res.audit.id, at: res.audit.at, actorId: res.audit.actorId, actorName: res.audit.actorName, action: res.audit.action, meta: res.audit.meta });
      });
      void refreshSnapshot(db, api);
      close();
      toast(USER_TEXT.saved);
    } catch (e) {
      setErr(e instanceof ApiError && e.status < 500 && e.code !== "forbidden" ? userErrorText(e.code, form.name.trim()) : USER_TEXT.notSaved);
    } finally {
      setSaving(false);
    }
  };

  const unlock = async (u: UserSnapshot) => {
    try {
      const api = apiFor(db);
      const res = await api.userUnlock(u.id);
      await db.transaction("rw", [db.users, db.audit], async () => {
        await db.users.put(res.user);
        await db.audit.put({ id: res.audit.id, at: res.audit.at, actorId: res.audit.actorId, actorName: res.audit.actorName, action: res.audit.action, meta: res.audit.meta });
      });
      void refreshSnapshot(db, api);
      toast(USER_TEXT.unlocked(u.name));
    } catch {
      toast(USER_TEXT.unlockOffline);
    }
  };

  const isOwnerForm = form?.role === "owner";
  void user;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5 p-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="font-display text-[22px] font-bold">Kelola pengguna</div>
          <div className="text-sm text-muted">Hanya pemilik yang dapat menambah kasir, mengatur jadwal shift, mengganti PIN, dan membuka kunci PIN. Setiap perubahan tercatat di log audit.</div>
        </div>
        <button onClick={() => { setForm({ ...NEW_USER }); setErr(""); }} className="h-12 whitespace-nowrap rounded-xl bg-accent px-5 font-bold text-white">
          Tambah pengguna
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-white">
        <div className="grid grid-cols-[minmax(0,1fr)_190px_170px_220px] gap-3 border-b border-line-soft px-5 py-3 text-[13px] font-semibold text-muted">
          <span>Nama</span>
          <span>Jadwal</span>
          <span>Status</span>
          <span />
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {rows.map((r) => (
            <div key={r.user.id} className="row grid min-h-[68px] grid-cols-[minmax(0,1fr)_190px_170px_220px] items-center gap-3 border-b border-line-faint px-5 py-2">
              <span>
                <span className="block font-semibold [overflow-wrap:anywhere]">{r.user.name}</span>
                <span className="block text-[13px] text-muted">{r.sub}</span>
              </span>
              <span className="[overflow-wrap:anywhere]">{r.jadwal}</span>
              <span className="justify-self-start rounded-md px-2 py-[3px] text-xs font-semibold" style={{ background: r.sbg, color: r.sfg }}>{r.status}</span>
              <span className="flex justify-end gap-2">
                {r.locked && (
                  <button aria-label="Buka kunci PIN" onClick={() => void unlock(r.user)} className="h-11 rounded-[10px] bg-accent px-3.5 text-sm font-semibold text-white">
                    Buka kunci
                  </button>
                )}
                <button aria-label="Ubah pengguna" onClick={() => { setForm(formFromUser(r.user)); setErr(""); }} className="ghost h-11 w-[88px] rounded-[10px] border border-control text-sm font-semibold">
                  Ubah
                </button>
              </span>
            </div>
          ))}
        </div>
        <div className="border-t border-line-soft px-5 py-3 text-[13px] text-muted">Pengguna tidak dihapus, hanya dinonaktifkan. Pengguna nonaktif tidak muncul di layar masuk, tetapi riwayat transaksi dan log audit mereka tetap tersimpan.</div>
      </div>

      {form && (
        <div className="fixed inset-0 z-40 flex items-center justify-center">
          <button aria-label="Tutup formulir pengguna" onClick={close} className="absolute inset-0 bg-[rgba(27,36,33,.5)]" />
          <div role="dialog" aria-modal="true" aria-label="Formulir pengguna" className="relative flex max-h-[740px] w-[560px] flex-col gap-4 overflow-auto rounded-2xl bg-white p-6">
            <div className="font-display text-[22px] font-bold">{form.id ? "Ubah pengguna" : "Tambah pengguna"}</div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="uname" className="text-sm font-semibold">Nama lengkap</label>
              <input id="uname" placeholder="Contoh: Sari Dewi" value={form.name} onChange={(e) => patch({ name: e.target.value })} className="box-border h-12 rounded-[10px] border border-control px-3.5 text-ink" />
            </div>
            {isOwnerForm && <div className="rounded-[10px] bg-line-soft px-3.5 py-3 text-sm text-ink">Pemilik selalu memiliki akses penuh. Jadwal shift tidak berlaku.</div>}
            {!isOwnerForm && (
              <>
                <div>
                  <div className="mb-1.5 text-sm font-semibold">Jadwal shift</div>
                  <div className="flex flex-wrap gap-2">
                    {SCHEDS.map(([label, k]) => (
                      <button key={k} aria-pressed={form.sched === k} onClick={() => patch({ sched: k })} className={`h-11 rounded-[10px] border px-4 text-sm font-semibold ${chip(form.sched === k)}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {form.sched === "khusus" && (
                  <div className="flex gap-4">
                    <div className="flex flex-1 flex-col gap-1.5">
                      <label htmlFor="ufrom" className="text-sm font-semibold">Jam mulai</label>
                      <input id="ufrom" inputMode="numeric" placeholder="07:00" value={form.from} onChange={(e) => patch({ from: hhmm(e.target.value) })} className="num box-border h-12 rounded-[10px] border border-control px-3.5 text-ink" />
                    </div>
                    <div className="flex flex-1 flex-col gap-1.5">
                      <label htmlFor="uto" className="text-sm font-semibold">Jam selesai</label>
                      <input id="uto" inputMode="numeric" placeholder="15:00" value={form.to} onChange={(e) => patch({ to: hhmm(e.target.value) })} className="num box-border h-12 rounded-[10px] border border-control px-3.5 text-ink" />
                    </div>
                  </div>
                )}
                <div className="text-[13px] text-muted">Kasir masih dapat masuk di luar jadwal, tetapi kejadian itu tercatat di log audit.</div>
              </>
            )}
            {form.id && !form.resetPin && (
              <div className="flex items-center justify-between gap-3 rounded-[10px] border border-line px-3.5 py-2.5">
                <div>
                  <div className="text-sm font-semibold">PIN</div>
                  <div className="text-[13px] text-muted">PIN tidak dapat dilihat lagi. Jika lupa, atur ulang PIN baru.</div>
                </div>
                <button onClick={() => patch({ resetPin: true, pin: "", pin2: "" })} className="ghost h-11 whitespace-nowrap rounded-[10px] border border-control px-4 text-sm font-semibold">
                  Atur ulang PIN
                </button>
              </div>
            )}
            {form.resetPin && (
              <>
                <div className="flex gap-4">
                  <div className="flex flex-1 flex-col gap-1.5">
                    <label htmlFor="upin" className="text-sm font-semibold">{form.id ? "PIN baru" : "PIN (4 digit)"}</label>
                    <input id="upin" type="password" inputMode="numeric" maxLength={4} autoComplete="off" placeholder="4 digit" value={form.pin} onChange={(e) => patch({ pin: digits4(e.target.value) })} className="num box-border h-12 rounded-[10px] border border-control px-3.5 text-ink" />
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5">
                    <label htmlFor="upin2" className="text-sm font-semibold">Ulangi PIN</label>
                    <input id="upin2" type="password" inputMode="numeric" maxLength={4} autoComplete="off" placeholder="4 digit" value={form.pin2} onChange={(e) => patch({ pin2: digits4(e.target.value) })} className="num box-border h-12 rounded-[10px] border border-control px-3.5 text-ink" />
                  </div>
                </div>
                <div className="text-[13px] text-muted">Berikan PIN langsung kepada yang bersangkutan. PIN disimpan dalam bentuk acak dan tidak dapat dilihat lagi, termasuk oleh pemilik.</div>
              </>
            )}
            {form.id && !isOwnerForm && (
              <div>
                <div className="mb-1.5 text-sm font-semibold">Boleh masuk</div>
                <div className="flex gap-2">
                  {([["Ya", true], ["Tidak", false]] as const).map(([label, v]) => (
                    <button key={label} aria-pressed={form.active === v} onClick={() => patch({ active: v })} className={`h-11 flex-1 rounded-[10px] border text-sm font-semibold ${chip(form.active === v)}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="min-h-[18px] text-[13px] font-semibold text-danger">{err}</div>
            <div className="flex gap-2.5">
              <button onClick={close} className="ghost h-[52px] w-[120px] rounded-xl border border-control font-semibold">
                Batal
              </button>
              <button onClick={save} disabled={saving} className="h-[52px] flex-1 rounded-xl bg-accent text-base font-bold text-white">
                Simpan pengguna
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
