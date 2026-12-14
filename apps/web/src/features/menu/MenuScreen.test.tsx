import "fake-indexeddb/auto";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuInput, MenuList, UserSnapshot } from "@laci/shared";
import { auditText } from "@laci/shared";

const uuid = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const LIST: MenuList = {
  categories: [{ id: uuid(1), name: "Kopi", sort: 0 }, { id: uuid(2), name: "Non-kopi", sort: 1 }, { id: uuid(3), name: "Makanan", sort: 2 }, { id: uuid(4), name: "Camilan", sort: 3 }],
  items: [
    { id: uuid(11), name: "Kopi Susu", categoryId: uuid(1), category: "Kopi", price: 22000, active: true, hasModifiers: true, photoUrl: null, deletable: true },
    { id: uuid(12), name: "Teh Tarik", categoryId: uuid(2), category: "Non-kopi", price: 15000, active: false, hasModifiers: false, photoUrl: "/media/t/x.jpg", deletable: false },
  ],
};
const menuList = vi.fn();
const menuSave = vi.fn();
const menuDelete = vi.fn();
vi.mock("../../sync/device", () => ({ apiFor: () => ({ menuList, menuSave, menuDelete }), refreshSnapshot: vi.fn(async () => "updated") }));

import { db } from "../../db/schema";
import { ToastProvider } from "../../ui/Toast";
import { MenuScreen } from "./MenuScreen";

const owner: UserSnapshot = { id: uuid(90), name: "Hendra Wijaya", role: "owner", pinSalt: "s", pinHash: "h", active: true, pinUnlockedAt: null, schedule: null };
const open = () =>
  render(
    <ToastProvider>
      <MenuScreen user={owner} />
    </ToastProvider>,
  );

beforeEach(async () => {
  menuList.mockReset().mockResolvedValue(LIST);
  menuSave.mockReset();
  menuDelete.mockReset();
  await db.audit.clear();
  await db.meta.clear();
});
afterEach(cleanup);

describe("layar Kelola menu", () => {
  it("menampilkan teks desain, daftar dengan status, cari dan filter kategori", async () => {
    open();
    expect(screen.getByText("Kelola menu")).toBeTruthy();
    expect(screen.getByText("Hanya pemilik yang dapat menambah menu, mengubah harga, atau menonaktifkan menu. Setiap perubahan tercatat di log audit.")).toBeTruthy();
    await screen.findByText("Kopi Susu");
    expect(screen.getByText("Rp22.000")).toBeTruthy();
    expect(screen.getByText("Tampil")).toBeTruthy();
    expect(screen.getByText("Nonaktif")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Cari menu"), { target: { value: "zzz" } });
    expect(screen.getByText("Menu tidak ditemukan. Ubah kata kunci atau pilih kategori Semua.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Cari menu"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Non-kopi" }));
    expect(screen.queryByText("Kopi Susu")).toBeNull();
    expect(screen.getByText("Teh Tarik")).toBeTruthy();
  });

  it("validasi formulir memakai teks desain dan tidak memanggil server", async () => {
    open();
    await screen.findByText("Kopi Susu");
    fireEvent.click(screen.getByRole("button", { name: "Tambah menu" }));
    const dlg = screen.getByRole("dialog", { name: "Formulir menu" });
    expect(within(dlg).getByText("Tambah menu")).toBeTruthy();
    expect(within(dlg).getByText("Belum ada foto")).toBeTruthy();
    expect(within(dlg).getByText("JPG atau PNG, maksimal 2 MB. Foto persegi paling pas.")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Simpan menu" }));
    expect(within(dlg).getByText("Isi nama menu.")).toBeTruthy();
    fireEvent.change(within(dlg).getByLabelText("Nama menu"), { target: { value: "kopi susu" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Simpan menu" }));
    expect(within(dlg).getByText("Isi harga lebih dari Rp0.")).toBeTruthy();
    fireEvent.change(within(dlg).getByLabelText("Harga jual (Rp)"), { target: { value: "2a2b000" } });
    expect((within(dlg).getByLabelText("Harga jual (Rp)") as HTMLInputElement).value).toBe("22000");
    fireEvent.click(within(dlg).getByRole("button", { name: "Simpan menu" }));
    expect(within(dlg).getByText("Nama menu sudah dipakai.")).toBeTruthy();
    expect(menuSave).not.toHaveBeenCalled();
    fireEvent.click(within(dlg).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("dialog", { name: "Formulir menu" })).toBeNull();
  });

  it("mengubah harga: kirim ke server, tulis baris audit lokal dengan ID yang sama, tampilkan toast", async () => {
    menuSave.mockImplementation(async (input: MenuInput) => ({
      item: { ...LIST.items[0]!, price: input.price },
      audit: { id: input.auditId, at: Date.now(), actorId: owner.id, actorName: owner.name, action: "menu_update", meta: { name: "Kopi Susu", changes: "harga Rp22.000 menjadi Rp24.000" } },
    }));
    open();
    await screen.findByText("Kopi Susu");
    fireEvent.click(screen.getAllByRole("button", { name: "Ubah menu" })[0]!);
    const dlg = screen.getByRole("dialog", { name: "Formulir menu" });
    expect(within(dlg).getByText("Ubah menu")).toBeTruthy();
    expect((within(dlg).getByLabelText("Nama menu") as HTMLInputElement).value).toBe("Kopi Susu");
    fireEvent.change(within(dlg).getByLabelText("Harga jual (Rp)"), { target: { value: "24000" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Simpan menu" }));
    await waitFor(() => expect(menuSave).toHaveBeenCalledTimes(1));
    const [input, photo] = menuSave.mock.calls[0] as [MenuInput, File | null];
    expect(input).toMatchObject({ id: uuid(11), name: "Kopi Susu", price: 24000, categoryId: uuid(1), hasModifiers: true, active: true, removePhoto: false });
    expect(photo).toBeNull();
    await screen.findByText("Rp24.000");
    expect((await screen.findByRole("status")).textContent).toBe("Menu disimpan.");
    const rows = await db.audit.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(input.auditId);
    expect(auditText(rows[0]!.action, rows[0]!.meta)).toBe("Menu Kopi Susu diubah: harga Rp22.000 menjadi Rp24.000");
  });

  it("foto lebih dari 2 MB ditolak di formulir; gagal simpan menampilkan galat dan menu tidak berubah", async () => {
    const { ApiError } = await import("../../sync/api");
    menuSave.mockRejectedValue(new ApiError(409, "name_taken"));
    open();
    await screen.findByText("Kopi Susu");
    fireEvent.click(screen.getAllByRole("button", { name: "Ubah menu" })[0]!);
    const dlg = screen.getByRole("dialog", { name: "Formulir menu" });
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "besar.jpg", { type: "image/jpeg" });
    fireEvent.change(dlg.querySelector("#mphoto")!, { target: { files: [big] } });
    expect(within(dlg).getByText("Ukuran foto maksimal 2 MB.")).toBeTruthy();
    expect(within(dlg).getByText("Belum ada foto")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Simpan menu" }));
    await within(dlg).findByText("Nama menu sudah dipakai.");
    expect(screen.getByRole("dialog", { name: "Formulir menu" })).toBeTruthy();
    expect(await db.audit.count()).toBe(0);
  });

  it("hapus foto pada menu berfoto mengirim removePhoto", async () => {
    menuSave.mockImplementation(async (input: MenuInput) => ({ item: { ...LIST.items[1]!, photoUrl: null }, audit: { id: input.auditId, at: 1, actorId: owner.id, actorName: owner.name, action: "menu_update", meta: { name: "Teh Tarik", changes: "foto diubah" } } }));
    open();
    await screen.findByText("Teh Tarik");
    fireEvent.click(screen.getAllByRole("button", { name: "Ubah menu" })[1]!);
    const dlg = screen.getByRole("dialog", { name: "Formulir menu" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Hapus foto" }));
    expect(within(dlg).getByText("Belum ada foto")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Simpan menu" }));
    await waitFor(() => expect(menuSave).toHaveBeenCalled());
    expect((menuSave.mock.calls[0] as [MenuInput])[0]).toMatchObject({ id: uuid(12), removePhoto: true, active: false });
  });
  it("hapus menu: tombol hanya untuk menu yang belum pernah terjual, ada konfirmasi, lalu hilang dari daftar dan tercatat di audit", async () => {
    menuDelete.mockImplementation(async (id: string, auditId: string) => ({ id, audit: { id: auditId, at: Date.now(), actorId: owner.id, actorName: owner.name, action: "menu_delete", meta: { name: "Kopi Susu", price: 22000, category: "Kopi" } } }));
    open();
    await screen.findByText("Kopi Susu");
    // Menu yang sudah pernah terjual (Teh Tarik): tidak ada tombol hapus.
    fireEvent.click(screen.getAllByRole("button", { name: "Ubah menu" })[1]!);
    expect(screen.queryByRole("button", { name: "Hapus menu" })).toBeNull();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Formulir menu" })).getByRole("button", { name: "Batal" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Ubah menu" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Hapus menu" }));
    fireEvent.click(within(screen.getByRole("alertdialog", { name: "Hapus menu" })).getByRole("button", { name: "Batal" }));
    expect(menuDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Hapus menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Ya, hapus" }));
    await waitFor(() => expect(menuDelete).toHaveBeenCalledTimes(1));
    expect(menuDelete.mock.calls[0]![0]).toBe(uuid(11));
    await waitFor(() => expect(screen.queryByText("Kopi Susu")).toBeNull());
    expect((await screen.findByRole("status")).textContent).toBe("Menu dihapus.");
    const rows = await db.audit.toArray();
    expect(auditText(rows[0]!.action, rows[0]!.meta)).toBe("Menu dihapus: Kopi Susu, Rp22.000, kategori Kopi");
  });

  it("hapus menu gagal (offline): menampilkan galat dan menu tetap ada", async () => {
    menuDelete.mockRejectedValue(new Error("offline"));
    open();
    await screen.findByText("Kopi Susu");
    fireEvent.click(screen.getAllByRole("button", { name: "Ubah menu" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Hapus menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Ya, hapus" }));
    expect(await screen.findByText("Menu belum terhapus. Pastikan perangkat online, lalu coba lagi.")).toBeTruthy();
    expect(screen.getAllByText("Kopi Susu").length).toBeGreaterThan(0);
  });
});
