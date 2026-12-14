import { useEffect, useRef, useState } from "react";
import { formatDateTimeLabel, RECOVERY_TEXT, recoveryStatusSchema, type SettingsInput, type StoreSettings } from "@laci/shared";
import { db } from "../../db/schema";
import { getOnline } from "../../sync/connectivity";
import { ApiError } from "../../sync/api";
import { apiFor } from "../../sync/device";
import { useToast } from "../../ui/Toast";
import { mediaSrc } from "../menu/media";
import { RecoveryCodeDialog } from "../recovery/RecoveryCodeDialog";
import { recoveryTimeLabel } from "../recovery/recovery";
import { checkQris, formFromSettings, isDirty, OFFLINE_SAVE, PAPER_OPTIONS, SAVED, serverErrorText, settingsProblem, useStoreSettings, type SettingsForm } from "./settings";

const chip = (on: boolean) => (on ? "border-accent bg-accent-soft text-accent-ink" : "border-control bg-white text-ink");
const input = "box-border h-12 min-w-0 rounded-[10px] border border-control px-3.5 text-ink";

/** Pengaturan gerai (Main.dc.html, layar Pengaturan): hanya pemilik. Menyimpan hanya bisa online; hasilnya dibawa ke kasir lewat sinkronisasi. */
export function SettingsScreen({ timeZone }: { timeZone: string }) {
  const toast = useToast();
  const saved = useStoreSettings();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const preview = useRef<string | null>(null);
  // Kode pemulihan: hanya status (kapan dibuat) yang tersimpan di perangkat; kodenya tampil sekali dan tidak pernah disimpan.
  const [recAt, setRecAt] = useState<number | null | undefined>(undefined);
  const [recCode, setRecCode] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const cached = recoveryStatusSchema.safeParse((await db.meta.get("recoveryStatus"))?.value);
      if (alive && cached.success) setRecAt(cached.data.createdAt);
      try {
        const fresh = await apiFor(db).recoveryStatus();
        await db.meta.put({ key: "recoveryStatus", value: fresh });
        if (alive) setRecAt(fresh.createdAt);
      } catch {
        if (alive && !cached.success) setRecAt(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  const makeCode = async () => {
    if (!getOnline()) return toast(RECOVERY_TEXT.createOffline);
    try {
      const r = await apiFor(db).recoveryCreate();
      setRecAt(r.createdAt);
      await db.meta.put({ key: "recoveryStatus", value: { createdAt: r.createdAt } });
      setRecCode(r.code);
    } catch {
      toast(RECOVERY_TEXT.createOffline);
    }
  };

  const revoke = () => {
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = null;
  };
  useEffect(() => revoke, []);
  // Isi formulir sekali dari pengaturan tersimpan; sinkronisasi latar tidak menimpa ketikan yang belum disimpan.
  useEffect(() => {
    if (saved && !form) setForm(formFromSettings(saved));
  }, [saved, form]);
  if (!saved || !form) return <div data-screen="pengaturan" className="min-h-0 flex-1" />;

  const patch = (p: Partial<SettingsForm>) => {
    setForm({ ...form, ...p });
    setErr("");
  };
  const reset = () => {
    revoke();
    setForm(formFromSettings(saved));
    setErr("");
  };
  const dirty = isDirty(form, saved);

  const pickQris = (file: File | undefined) => {
    if (!file) return;
    const bad = checkQris(file);
    if (bad) return setErr(bad);
    revoke();
    preview.current = URL.createObjectURL(file);
    patch({ qris: preview.current, qrisFile: file });
  };

  const save = async () => {
    if (saving) return;
    const problem = settingsProblem(form);
    if (problem) return setErr(problem);
    if (!getOnline()) return setErr(OFFLINE_SAVE);
    const body: SettingsInput = {
      shopName: form.shopName.trim(), address: form.address.trim(), phone: form.phone.trim(), footer: form.footer.trim(), paperWidth: form.paperWidth,
      bank: form.bank.trim(), accountNo: form.accountNo, accountName: form.accountName.trim(), auditId: crypto.randomUUID(), removeQris: form.qris === "" && !form.qrisFile,
    };
    setSaving(true);
    try {
      const res = await apiFor(db).settingsSave(body, form.qrisFile);
      await db.meta.put({ key: "settings", value: res.settings });
      await db.audit.put({ id: res.audit.id, at: res.audit.at, actorId: res.audit.actorId, actorName: res.audit.actorName, action: res.audit.action, meta: res.audit.meta });
      if (res.settings.qrisUrl) void fetch(mediaSrc(res.settings.qrisUrl)).catch(() => undefined); // simpan gambar di perangkat agar tampil offline
      revoke();
      setForm(formFromSettings(res.settings));
      toast(SAVED);
    } catch (e) {
      setErr(e instanceof ApiError ? serverErrorText(e.code) : OFFLINE_SAVE);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-screen="pengaturan" className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-auto p-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="font-display text-[22px] font-bold">Pengaturan gerai</div>
          <div className="text-sm text-muted">Hanya pemilik yang dapat mengubah pengaturan. Setiap perubahan tercatat di log audit.</div>
        </div>
        <div className="flex items-center gap-2.5">
          <button onClick={reset} disabled={!dirty} className="ghost h-12 rounded-xl border border-control px-[18px] font-semibold">
            Batalkan perubahan
          </button>
          <button onClick={save} disabled={!dirty || saving} className="h-12 rounded-xl bg-accent px-5 font-bold text-white">
            Simpan pengaturan
          </button>
        </div>
      </div>
      <div role="alert" className="min-h-[18px] text-[13px] font-semibold text-danger">
        {err}
      </div>

      <section className="flex flex-col gap-3.5 rounded-xl border border-line bg-white p-5">
        <div>
          <h2 className="m-0 font-display text-lg font-bold">Identitas gerai dan struk</h2>
          <div className="text-[13px] text-muted">Tampil di layar masuk, header, dan struk.</div>
        </div>
        <div className="flex gap-4">
          <Field id="sshop" label="Nama gerai" ph="Contoh: Kedai Pelita" value={form.shopName} on={(v) => patch({ shopName: v })} grow />
          <Field id="sphone" label="Telepon" ph="Contoh: 0411 555 0123" value={form.phone} on={(v) => patch({ phone: v })} width="w-60" />
        </div>
        <Field id="saddr" label="Alamat" ph="Contoh: Jl. Perintis Kemerdekaan No. 12, Makassar" value={form.address} on={(v) => patch({ address: v })} />
        <Field id="sfoot" label="Teks penutup struk" ph="Contoh: Terima kasih" value={form.footer} on={(v) => patch({ footer: v })} />
        <div>
          <div className="mb-1.5 text-sm font-semibold">Lebar kertas struk</div>
          <div className="flex gap-2">
            {PAPER_OPTIONS.map((o) => (
              <button key={o.width} aria-pressed={form.paperWidth === o.width} onClick={() => patch({ paperWidth: o.width })} className={`h-11 rounded-[10px] border px-5 text-sm font-semibold ${chip(form.paperWidth === o.width)}`}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3.5 rounded-xl border border-line bg-white p-5">
        <div>
          <h2 className="m-0 font-display text-lg font-bold">Pembayaran non-tunai</h2>
          <div className="text-[13px] text-muted">Rekening dan kode QRIS ini ditampilkan ke kasir saat pelanggan memilih Transfer atau QRIS.</div>
        </div>
        <div className="text-sm font-semibold">Rekening transfer bank</div>
        <div className="flex gap-4">
          <Field id="sbank" label="Bank" ph="Contoh: BCA" value={form.bank} on={(v) => patch({ bank: v })} width="w-40" />
          <Field id="srek" label="Nomor rekening" ph="Contoh: 1234567890" value={form.accountNo} on={(v) => patch({ accountNo: v.replace(/\D/g, "") })} grow inputMode="numeric" num />
          <Field id="srekn" label="Atas nama" ph="Contoh: Kedai Pelita" value={form.accountName} on={(v) => patch({ accountName: v })} grow />
        </div>
        <div className="border-t border-line-soft pt-3.5" />
        <div className="text-sm font-semibold">QRIS statis</div>
        <div className="flex items-center gap-5">
          <div className="flex h-[132px] w-[132px] flex-none items-center justify-center overflow-hidden rounded-[10px] border border-control bg-white text-center text-xs text-muted">
            {form.qris ? <img src={form.qrisFile ? form.qris : mediaSrc(form.qris)} alt="Kode QRIS gerai" className="block h-full w-full object-contain" /> : <span className="p-2">QRIS belum diatur</span>}
          </div>
          <div className="flex flex-1 flex-col gap-2">
            <div className="flex gap-2">
              <label htmlFor="qrisfile" className="flex h-11 cursor-pointer items-center rounded-[10px] border border-control bg-white px-4 text-sm font-semibold">
                Unggah kode QRIS
              </label>
              {form.qris && (
                <button onClick={() => { revoke(); patch({ qris: "", qrisFile: null }); }} className="ghost h-11 rounded-[10px] border border-control px-4 text-sm font-semibold">
                  Hapus
                </button>
              )}
            </div>
            <input id="qrisfile" type="file" accept="image/png,image/jpeg" onChange={(e) => { pickQris(e.target.files?.[0]); e.target.value = ""; }} className="pointer-events-none absolute h-px w-px opacity-0" />
            <div className="text-[13px] text-muted">Unggah gambar QRIS statis gerai (JPG atau PNG, maksimal 2 MB). Pelanggan memindai kode ini dan memasukkan nominal sendiri. Kasir memeriksa dana masuk di HP, lalu menekan tombol konfirmasi di layar pembayaran.</div>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-line bg-white p-5">
        <div>
          <h2 className="m-0 font-display text-lg font-bold">Keamanan akun pemilik</h2>
          <div className="text-[13px] text-muted">Kode pemulihan dipakai bila pemilik lupa PIN. Simpan di tempat aman.</div>
        </div>
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="font-semibold">Kode pemulihan PIN pemilik</span>
            <span className={`self-start rounded-md px-2 py-[3px] text-xs font-semibold ${recAt ? "bg-accent-soft text-accent-ink" : "bg-warn-soft text-warn"}`}>
              {recAt ? `Dibuat ${recoveryTimeLabel(formatDateTimeLabel(new Date(recAt), timeZone))}` : "Belum dibuat"}
            </span>
          </div>
          <button onClick={makeCode} className="ghost h-12 rounded-xl border border-control px-[18px] font-semibold">
            {recAt ? "Buat kode pemulihan baru" : "Buat kode pemulihan"}
          </button>
        </div>
        <div className="text-[13px] text-muted">Membuat kode baru membuat kode lama tidak berlaku. Jika kode hilang dan PIN terlupa, hubungi penyedia Laci untuk verifikasi dan pengaturan ulang PIN.</div>
      </section>
      {recCode && <RecoveryCodeDialog code={recCode} onDone={() => setRecCode(null)} />}
    </div>
  );
}

function Field({ id, label, ph, value, on, grow, width, inputMode, num }: { id: string; label: string; ph: string; value: string; on: (v: string) => void; grow?: boolean; width?: string; inputMode?: "numeric"; num?: boolean }) {
  return (
    <div className={`flex flex-col gap-1.5 ${grow ? "flex-1" : ""} ${width ?? ""}`}>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <input id={id} placeholder={ph} value={value} inputMode={inputMode} onChange={(e) => on(e.target.value)} className={`${input} ${num ? "num" : ""}`} />
    </div>
  );
}

export type { StoreSettings };
