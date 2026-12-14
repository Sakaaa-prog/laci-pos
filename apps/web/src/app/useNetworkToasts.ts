import { useEffect, useRef } from "react";
import { useConnectivity } from "../sync/connectivity";

/** Teks persis desain (Main.dc.html, tombol simulasi jaringan). */
export const NET_TEXT = {
  offline: "Mode offline: transaksi disimpan di perangkat dan disinkronkan otomatis.",
  synced: (n: number) => `${n} transaksi berhasil disinkronkan ke server.`,
  online: "Koneksi kembali online.",
} as const;

/** Batas menunggu antrean kosong setelah kembali online sebelum cukup menampilkan "Koneksi kembali online.". */
export const SYNC_WAIT_MS = 30_000;

/**
 * Satu toast per perubahan status jaringan (tanpa toast saat aplikasi pertama dimuat dalam keadaan yang sama):
 * offline → "Mode offline..."; kembali online → bila ada transaksi tertunda, tunggu sampai terkirim lalu
 * "N transaksi berhasil disinkronkan ke server." (N = jumlah tertunda saat koneksi kembali), selain itu "Koneksi kembali online.".
 * Bila antrean belum kosong setelah `SYNC_WAIT_MS` atau koneksi putus lagi, yang tampil hanya toast status terbaru.
 */
export function useNetworkToasts(pending: number, toast: (msg: string) => void) {
  const online = useConnectivity();
  const prev = useRef(online);
  const pendingRef = useRef(pending);
  const waiting = useRef<{ n: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  pendingRef.current = pending;

  const clearWait = () => {
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = null;
  };
  useEffect(() => {
    if (online === prev.current) return;
    prev.current = online;
    clearWait();
    if (!online) return toast(NET_TEXT.offline);
    const n = pendingRef.current;
    if (n === 0) return toast(NET_TEXT.online);
    waiting.current = { n, timer: setTimeout(() => { waiting.current = null; toast(NET_TEXT.online); }, SYNC_WAIT_MS) };
  }, [online]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (pending === 0 && waiting.current) {
      const { n } = waiting.current;
      clearWait();
      toast(NET_TEXT.synced(n));
    }
  }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => clearWait, []);
}
