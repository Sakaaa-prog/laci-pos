import { useEffect, useRef, useState } from "react";
import { formatRupiah, menuListSchema, type MenuInput, type MenuItem, type MenuList, type UserSnapshot } from "@laci/shared";
import { db } from "../../db/schema";
import { apiFor, refreshSnapshot } from "../../sync/device";
import { ApiError } from "../../sync/api";
import { useToast } from "../../ui/Toast";
import { styleFor } from "../jual/icons";
import { mediaSrc } from "./media";
import { checkPhoto, DELETE_FAILED, DELETE_SOLD, errorText, filterMenu, formFromItem, newForm, SAVE_FAILED, validateForm, type MenuForm } from "./menu";

const CATS = ["Semua", "Kopi", "Non-kopi", "Makanan", "Camilan"];
const NO_LIST: MenuList = { categories: [], items: [] };

async function cached(): Promise<MenuList> {
  const r = menuListSchema.safeParse((await db.meta.get("menuList"))?.value);
  return r.success ? r.data : NO_LIST;
}

const chip = (on: boolean) => (on ? "border-accent bg-accent-soft text-accent-ink" : "border-control bg-white text-ink");

/** Kelola menu (Main.dc.html, layar Menu): hanya pemilik. Mengubah master data hanya bisa online; daftar terakhir disimpan untuk dilihat offline. */
export function MenuScreen({ user }: { user: UserSnapshot }) {
  const toast = useToast();
  const [list, setList] = useState<MenuList>(NO_LIST);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("Semua");
  const [form, setForm] = useState<MenuForm | null>(null);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const preview = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const c = await cached();
      if (alive && c.items.length) setList(c);
      try {
        const fresh = await apiFor(db).menuList();
        await db.meta.put({ key: "menuList", value: fresh });
        if (alive) setList(fresh);
      } catch {
        /* offline: tetap memakai daftar tersimpan */
      }
    })();
    return () => {
      alive = false;
    };
  }, [user.id]);

  const rows = filterMenu(list.items, q, cat);
  const revoke = () => {
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = null;
  };
  const close = () => {
    revoke();
    setForm(null);
    setErr("");
    setConfirmDel(false);
  };
  // Aksesibilitas: tombol Escape menutup formulir (sama dengan ketukan di area gelap).
  const open = !!form;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (confirmDel) setConfirmDel(false);
      else close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, confirmDel]); // eslint-disable-line react-hooks/exhaustive-deps
  const patch = (p: Partial<MenuForm>) => {
    setForm((f) => (f ? { ...f, ...p } : f));
    setErr("");
  };

  const pickPhoto = (file: File | undefined) => {
    if (!file) return;
    const bad = checkPhoto(file);
    if (bad) return setErr(bad);
    revoke();
    preview.current = URL.createObjectURL(file);
    patch({ photo: preview.current, file, removePhoto: false });
  };

  const save = async () => {
    if (!form || saving) return;
    const problem = validateForm(form, list.items);
    if (problem) return setErr(problem);
    const input: MenuInput = { id: form.id ?? crypto.randomUUID(), auditId: crypto.randomUUID(), name: form.name.trim(), price: parseInt(form.price, 10), categoryId: form.categoryId, hasModifiers: form.hasModifiers, active: form.active, removePhoto: form.removePhoto && !form.file };
    setSaving(true);
    try {
      const api = apiFor(db);
      const res = await api.menuSave(input, form.file);
      // Baris audit yang sama (ID dari klien) ditulis lokal agar langsung tampil di Log audit; server sudah menyimpannya.
      await db.audit.put({ id: res.audit.id, at: res.audit.at, actorId: res.audit.actorId, actorName: res.audit.actorName, action: res.audit.action, meta: res.audit.meta });
      const items = list.items.some((i) => i.id === res.item.id) ? list.items.map((i) => (i.id === res.item.id ? res.item : i)) : [...list.items, res.item];
      const next = { ...list, items };
      setList(next);
      await db.meta.put({ key: "menuList", value: next });
      void refreshSnapshot(db, api); // katalog kasir diperbarui lewat sinkronisasi snapshot
      close();
      toast("Menu disimpan.");
    } catch (e) {
      setErr(e instanceof ApiError ? errorText(e.code) : SAVE_FAILED);
    } finally {
      setSaving(false);
    }
  };

  const deletable = !!form?.id && !!list.items.find((i) => i.id === form.id)?.deletable;
  // Tambahan di luar desain (ARCHITECTURE 9.3): hapus menu yang belum pernah terjual, hanya online.
  const remove = async () => {
    if (!form?.id || saving) return;
    setSaving(true);
    try {
      const api = apiFor(db);
      const res = await api.menuDelete(form.id, crypto.randomUUID());
      await db.audit.put({ id: res.audit.id, at: res.audit.at, actorId: res.audit.actorId, actorName: res.audit.actorName, action: res.audit.action, meta: res.audit.meta });
      const next = { ...list, items: list.items.filter((i) => i.id !== res.id) };
      setList(next);
      await db.meta.put({ key: "menuList", value: next });
      void refreshSnapshot(db, api);
      close();
      toast("Menu dihapus.");
    } catch (e) {
      setConfirmDel(false);
      setErr(e instanceof ApiError && e.code === "menu_sold" ? DELETE_SOLD : DELETE_FAILED);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5 p-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="font-display text-[22px] font-bold">Kelola menu</div>
          <div className="text-sm text-muted">Hanya pemilik yang dapat menambah menu, mengubah harga, atau menonaktifkan menu. Setiap perubahan tercatat di log audit.</div>
        </div>
        <button onClick={() => { revoke(); setForm(newForm(list.categories)); setErr(""); }} className="h-12 rounded-xl bg-accent px-5 font-bold text-white">
          Tambah menu
        </button>
      </div>
      <div className="flex items-center gap-2.5">
        <input aria-label="Cari menu" placeholder="Cari menu" value={q} onChange={(e) => setQ(e.target.value)} className="box-border h-11 w-[280px] rounded-[10px] border border-control bg-white px-3.5 text-ink" />
        <div className="flex flex-wrap gap-2">
          {CATS.map((c) => (
            <button key={c} aria-pressed={cat === c} onClick={() => setCat(c)} className={`h-11 rounded-[22px] border px-4 text-sm font-semibold ${chip(cat === c)}`}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-white">
        <div className="grid grid-cols-[64px_minmax(0,1fr)_120px_120px_120px_88px] gap-3 border-b border-line-soft px-5 py-3 text-[13px] font-semibold text-muted">
          <span>Foto</span>
          <span>Nama menu</span>
          <span>Kategori</span>
          <span className="text-right">Harga</span>
          <span>Status</span>
          <span />
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {rows.map((m) => (
            <MenuRow key={m.id} m={m} onEdit={() => { revoke(); setForm(formFromItem(m)); setErr(""); }} />
          ))}
          {rows.length === 0 && <div className="p-8 text-center text-muted">Menu tidak ditemukan. Ubah kata kunci atau pilih kategori Semua.</div>}
        </div>
      </div>

      {form && (
        <div className="fixed inset-0 z-40 flex items-center justify-center">
          <button aria-label="Tutup formulir menu" onClick={close} className="absolute inset-0 bg-[rgba(27,36,33,.5)]" />
          <div role="dialog" aria-modal="true" aria-label="Formulir menu" className="relative flex max-h-[740px] w-[560px] flex-col gap-4 overflow-auto rounded-2xl bg-white p-6">
            <div className="font-display text-[22px] font-bold">{form.id ? "Ubah menu" : "Tambah menu"}</div>
            <div className="flex items-center gap-4">
              <div className="flex h-24 w-24 flex-none items-center justify-center overflow-hidden rounded-xl bg-line-soft text-center text-xs text-muted">
                {form.photo ? <img src={form.photo.startsWith("blob:") ? form.photo : mediaSrc(form.photo)} alt="Foto menu" className="block h-full w-full object-cover" /> : <span className="p-1.5">Belum ada foto</span>}
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <label htmlFor="mphoto" className="flex h-11 cursor-pointer items-center rounded-[10px] border border-control bg-white px-4 text-sm font-semibold">
                    Unggah foto
                  </label>
                  {form.photo && (
                    <button onClick={() => { revoke(); patch({ photo: "", file: null, removePhoto: true }); }} className="ghost h-11 rounded-[10px] border border-control px-4 text-sm font-semibold">
                      Hapus foto
                    </button>
                  )}
                </div>
                <input id="mphoto" type="file" accept="image/png,image/jpeg" onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} className="pointer-events-none absolute h-px w-px opacity-0" />
                <div className="text-[13px] text-muted">JPG atau PNG, maksimal 2 MB. Foto persegi paling pas.</div>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="mname" className="text-sm font-semibold">Nama menu</label>
              <input id="mname" placeholder="Contoh: Kopi Susu" value={form.name} onChange={(e) => patch({ name: e.target.value })} className="box-border h-12 rounded-[10px] border border-control px-3.5 text-ink" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="mprice" className="text-sm font-semibold">Harga jual (Rp)</label>
              <input id="mprice" inputMode="numeric" placeholder="Contoh: 22000" value={form.price} onChange={(e) => patch({ price: e.target.value.replace(/\D/g, "") })} className="num box-border h-12 rounded-[10px] border border-control px-3.5 text-ink" />
            </div>
            <div>
              <div className="mb-1.5 text-sm font-semibold">Kategori</div>
              <div className="flex flex-wrap gap-2">
                {list.categories.map((c) => (
                  <button key={c.id} aria-pressed={form.categoryId === c.id} onClick={() => patch({ categoryId: c.id })} className={`h-11 rounded-[10px] border px-4 text-sm font-semibold ${chip(form.categoryId === c.id)}`}>
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-4">
              <YesNo title="Pilihan ukuran, gula, dan tambahan" value={form.hasModifiers} onChange={(v) => patch({ hasModifiers: v })} />
              <YesNo title="Tampil di layar Jual" value={form.active} onChange={(v) => patch({ active: v })} />
            </div>
            <div className="min-h-[18px] text-[13px] font-semibold text-danger">{err}</div>
            {deletable && (
              <button onClick={() => { setErr(""); setConfirmDel(true); }} disabled={saving} className="ghost h-11 rounded-xl border border-danger font-semibold text-danger">
                Hapus menu
              </button>
            )}
            <div className="flex gap-2.5">
              <button onClick={close} className="ghost h-[52px] w-[120px] rounded-xl border border-control font-semibold">
                Batal
              </button>
              <button onClick={save} disabled={saving} className="h-[52px] flex-1 rounded-xl bg-accent text-base font-bold text-white">
                Simpan menu
              </button>
            </div>
          </div>
          {confirmDel && (
            <div className="absolute inset-0 z-50 flex items-center justify-center">
              <button aria-label="Batal hapus menu" onClick={() => setConfirmDel(false)} className="absolute inset-0 bg-[rgba(27,36,33,.5)]" />
              <div role="alertdialog" aria-modal="true" aria-label="Hapus menu" className="relative flex w-[420px] flex-col gap-3 rounded-2xl bg-white p-6">
                <div className="font-display text-xl font-bold">Hapus menu?</div>
                <div className="text-sm text-muted">{form.name.trim() || "Menu ini"} akan dihapus dari daftar menu dan layar Jual. Menu yang sudah terhapus tidak dapat dikembalikan. Penghapusan tercatat di log audit.</div>
                <div className="flex gap-2.5">
                  <button onClick={() => setConfirmDel(false)} className="ghost h-[52px] flex-1 rounded-xl border border-control font-semibold">
                    Batal
                  </button>
                  <button onClick={remove} disabled={saving} className="h-[52px] flex-1 rounded-xl bg-danger text-base font-bold text-white">
                    Ya, hapus
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function YesNo({ title, value, onChange }: { title: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex-1">
      <div className="mb-1.5 text-sm font-semibold">{title}</div>
      <div className="flex gap-2">
        {([["Ya", true], ["Tidak", false]] as const).map(([label, v]) => (
          <button key={label} aria-pressed={value === v} onClick={() => onChange(v)} className={`h-11 flex-1 rounded-[10px] border text-sm font-semibold ${chip(value === v)}`}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function MenuRow({ m, onEdit }: { m: MenuItem; onEdit: () => void }) {
  const st = styleFor(m.category);
  return (
    <div className="row grid min-h-16 grid-cols-[64px_minmax(0,1fr)_120px_120px_120px_88px] items-center gap-3 border-b border-line-faint px-5 py-2">
      <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-[10px] font-display text-lg font-bold" style={{ background: st.tint, color: st.ink }}>
        {m.photoUrl ? <img src={mediaSrc(m.photoUrl)} alt="" className="block h-full w-full object-cover" /> : m.name.charAt(0).toUpperCase()}
      </span>
      <span className="font-semibold [overflow-wrap:anywhere]">{m.name}</span>
      <span>{m.category}</span>
      <span className="num text-right font-semibold">{formatRupiah(m.price)}</span>
      <span className={`justify-self-start rounded-md px-2 py-[3px] text-xs font-semibold ${m.active ? "bg-accent-soft text-accent-ink" : "bg-line-soft text-ink"}`}>{m.active ? "Tampil" : "Nonaktif"}</span>
      <button aria-label="Ubah menu" onClick={onEdit} className="ghost h-11 rounded-[10px] border border-control text-sm font-semibold">
        Ubah
      </button>
    </div>
  );
}
