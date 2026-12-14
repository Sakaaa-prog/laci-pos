import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setOnline } from "../sync/connectivity";
import { NET_TEXT, SYNC_WAIT_MS, useNetworkToasts } from "./useNetworkToasts";

beforeEach(() => {
  vi.useFakeTimers();
  setOnline(true);
});
afterEach(() => {
  vi.useRealTimers();
  setOnline(true);
});

function setup(pending = 0) {
  const toast = vi.fn();
  const h = renderHook(({ p }) => useNetworkToasts(p, toast), { initialProps: { p: pending } });
  return { toast, ...h };
}

describe("toast perubahan jaringan", () => {
  it("tidak ada toast saat dimuat; offline lalu online tanpa antrean: satu toast tiap perubahan", () => {
    const { toast } = setup();
    expect(toast).not.toHaveBeenCalled();
    act(() => setOnline(false));
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenLastCalledWith(NET_TEXT.offline);
    act(() => setOnline(false)); // tanpa perubahan: tidak ada toast
    act(() => setOnline(true));
    expect(toast).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenLastCalledWith("Koneksi kembali online.");
  });

  it("kembali online dengan 3 transaksi tertunda: menunggu terkirim lalu satu toast jumlahnya", () => {
    const { toast, rerender } = setup(0);
    act(() => setOnline(false));
    rerender({ p: 3 });
    act(() => setOnline(true));
    expect(toast).toHaveBeenCalledTimes(1); // belum ada toast online; menunggu
    rerender({ p: 1 });
    expect(toast).toHaveBeenCalledTimes(1);
    rerender({ p: 0 });
    expect(toast).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenLastCalledWith("3 transaksi berhasil disinkronkan ke server.");
    act(() => void vi.advanceTimersByTime(SYNC_WAIT_MS * 2));
    expect(toast).toHaveBeenCalledTimes(2); // tidak ada toast tambahan
  });

  it("antrean tidak kosong setelah batas waktu: cukup 'Koneksi kembali online.'", () => {
    const { toast, rerender } = setup(2);
    act(() => setOnline(false));
    act(() => setOnline(true));
    act(() => void vi.advanceTimersByTime(SYNC_WAIT_MS + 1));
    expect(toast).toHaveBeenLastCalledWith("Koneksi kembali online.");
    rerender({ p: 0 });
    expect(toast).toHaveBeenCalledTimes(2);
  });

  it("koneksi putus lagi saat menunggu: hanya toast offline, tanpa toast sinkron susulan", () => {
    const { toast, rerender } = setup(2);
    act(() => setOnline(false));
    act(() => setOnline(true));
    act(() => setOnline(false));
    rerender({ p: 0 });
    expect(toast.mock.calls.map((c) => c[0])).toEqual([NET_TEXT.offline, NET_TEXT.offline]);
  });
});
