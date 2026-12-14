import { MENU_PHOTO_MAX_BYTES, type MenuItem, type MenuList } from "@laci/shared";

/** Daftar kelola menu: cari nama (tanpa membedakan huruf besar/kecil) dan filter kategori ("Semua" = tanpa filter). */
export function filterMenu(items: MenuItem[], query: string, category: string): MenuItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((i) => (category === "Semua" || i.category === category) && (!q || i.name.toLowerCase().includes(q)));
}

export interface MenuForm {
  id: string | null;
  name: string;
  /** Hanya angka. */
  price: string;
  categoryId: string;
  hasModifiers: boolean;
  active: boolean;
  /** Foto yang sedang tampil di formulir: alamat server atau pratinjau lokal; "" bila tidak ada. */
  photo: string;
  /** Berkas foto baru yang belum diunggah. */
  file: File | null;
  /** Foto lama dibuang tanpa pengganti. */
  removePhoto: boolean;
}

export const newForm = (categories: MenuList["categories"]): MenuForm => ({ id: null, name: "", price: "", categoryId: categories[0]?.id ?? "", hasModifiers: false, active: true, photo: "", file: null, removePhoto: false });

export const formFromItem = (i: MenuItem): MenuForm => ({ id: i.id, name: i.name, price: String(i.price), categoryId: i.categoryId, hasModifiers: i.hasModifiers, active: i.active, photo: i.photoUrl ?? "", file: null, removePhoto: false });

/** Teks galat formulir dari desain; null bila valid. Urutan: nama, harga, nama ganda. */
export function validateForm(f: MenuForm, items: MenuItem[]): string | null {
  const name = f.name.trim();
  if (!name) return "Isi nama menu.";
  if ((parseInt(f.price, 10) || 0) <= 0) return "Isi harga lebih dari Rp0.";
  if (items.some((x) => x.id !== f.id && x.name.toLowerCase() === name.toLowerCase())) return "Nama menu sudah dipakai.";
  return null;
}

export const PHOTO_TOO_BIG = "Ukuran foto maksimal 2 MB.";
// Tambahan di luar desain (menunggu persetujuan, ARCHITECTURE 9.3): desain tidak punya teks untuk dua kegagalan ini.
export const PHOTO_BAD_TYPE = "Foto harus berformat JPG atau PNG.";
// Tambahan di luar desain (menunggu persetujuan, ARCHITECTURE 9.3): hapus menu.
export const DELETE_FAILED = "Menu belum terhapus. Pastikan perangkat online, lalu coba lagi.";
export const DELETE_SOLD = "Menu ini sudah pernah terjual, jadi tidak dapat dihapus. Nonaktifkan saja.";
export const SAVE_FAILED = "Menu belum tersimpan. Pastikan perangkat online, lalu coba lagi.";

/** Periksa berkas foto sebelum dipakai: JPG atau PNG, maksimal 2 MB. Mengembalikan teks galat atau null. */
export function checkPhoto(file: { size: number; type: string }): string | null {
  if (file.size > MENU_PHOTO_MAX_BYTES) return PHOTO_TOO_BIG;
  if (file.type !== "image/jpeg" && file.type !== "image/png") return PHOTO_BAD_TYPE;
  return null;
}

/** Teks galat untuk kode galat server. */
export function errorText(code: string): string {
  switch (code) {
    case "name_taken":
      return "Nama menu sudah dipakai.";
    case "photo_size":
      return PHOTO_TOO_BIG;
    case "photo_type":
      return PHOTO_BAD_TYPE;
    case "menu_sold":
      return DELETE_SOLD;
    default:
      return SAVE_FAILED;
  }
}
