import { RECOVERY_TEXT } from "@laci/shared";
import { useToast } from "../../ui/Toast";

/** Dialog "Kode pemulihan baru" (Main.dc.html): kode tampil sekali. Tidak dapat ditutup tanpa "Saya sudah menyimpan kode" (tanpa Escape atau ketuk luar). */
export function RecoveryCodeDialog({ code, onDone }: { code: string; onDone: () => void }) {
  const toast = useToast();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(27,36,33,.5)]">
      <div role="dialog" aria-label="Kode pemulihan baru" className="flex w-[500px] max-w-[calc(100vw-24px)] flex-col gap-3.5 rounded-2xl bg-white p-7">
        <div className="font-display text-[22px] font-bold">Kode pemulihan baru</div>
        <div className="rounded-xl bg-chip p-[18px] text-center font-['Courier_New',monospace] text-[30px] font-bold tracking-[2px]">{code}</div>
        <div className="text-sm text-muted">Catat atau cetak kode ini dan simpan di tempat aman. Kode hanya ditampilkan sekali dan tidak dapat dilihat lagi. Kode lama sudah tidak berlaku.</div>
        <div className="flex gap-2.5">
          <button
            onClick={() => {
              void navigator.clipboard?.writeText(code).catch(() => undefined);
              toast(RECOVERY_TEXT.copied);
            }}
            className="ghost h-[52px] flex-1 rounded-xl border border-control font-semibold"
          >
            Salin kode
          </button>
          <button onClick={onDone} className="h-[52px] flex-1 rounded-xl bg-accent font-bold text-white">
            Saya sudah menyimpan kode
          </button>
        </div>
      </div>
    </div>
  );
}
