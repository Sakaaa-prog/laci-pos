export interface CartModifier {
  groupName: string;
  optionName: string;
  priceDelta: number;
}
export interface CartLine {
  /** produk + detail: baris dengan pilihan yang sama digabung. */
  key: string;
  productId: string;
  name: string;
  detail: string;
  unit: number;
  cost: number;
  qty: number;
  modifiers: CartModifier[];
}

export const cartCount = (cart: CartLine[]) => cart.reduce((a, l) => a + l.qty, 0);

export function addLine(cart: CartLine[], line: Omit<CartLine, "qty" | "key">): CartLine[] {
  const key = `${line.productId}|${line.detail}`;
  const found = cart.find((l) => l.key === key);
  if (found) return cart.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
  return [...cart, { ...line, key, qty: 1 }];
}

/** Ubah jumlah; bila jadi nol baris dihapus dan dikembalikan sebagai `removed` (untuk "Urungkan"). */
export function changeQty(cart: CartLine[], key: string, delta: number): { cart: CartLine[]; removed?: CartLine } {
  const line = cart.find((l) => l.key === key);
  if (!line) return { cart };
  if (line.qty + delta <= 0) return { cart: cart.filter((l) => l.key !== key), removed: line };
  return { cart: cart.map((l) => (l.key === key ? { ...l, qty: l.qty + delta } : l)) };
}

export interface ModifierGroupView {
  id: string;
  name: string;
  selection: "single" | "multi";
  required: boolean;
  options: { id: string; name: string; priceDelta: number; isDefault: boolean }[];
}

/** Pilihan di lembar modifier: satu opsi per grup single, himpunan opsi per grup multi. */
export type SheetSelection = Record<string, string[]>;

export function defaultSelection(groups: ModifierGroupView[]): SheetSelection {
  return Object.fromEntries(groups.map((g) => [g.id, g.selection === "single" ? g.options.filter((o) => o.isDefault).map((o) => o.id).slice(0, 1) : []]));
}

export function toggleOption(groups: ModifierGroupView[], sel: SheetSelection, groupId: string, optionId: string): SheetSelection {
  const g = groups.find((x) => x.id === groupId);
  if (!g) return sel;
  const cur = sel[groupId] ?? [];
  if (g.selection === "single") return { ...sel, [groupId]: [optionId] };
  return { ...sel, [groupId]: cur.includes(optionId) ? cur.filter((o) => o !== optionId) : [...cur, optionId] };
}

/** Harga satuan, teks detail ("Besar · gula kurang · +Shot tambahan"), dan salinan pilihan untuk struk. */
export function resolveSelection(basePrice: number, groups: ModifierGroupView[], sel: SheetSelection) {
  let unit = basePrice;
  const detail: string[] = [];
  const modifiers: CartModifier[] = [];
  for (const g of groups) {
    const chosen = g.options.filter((o) => (sel[g.id] ?? []).includes(o.id));
    for (const o of chosen) {
      unit += o.priceDelta;
      modifiers.push({ groupName: g.name, optionName: o.name, priceDelta: o.priceDelta });
    }
    if (g.selection === "single") {
      const o = chosen[0];
      if (o) detail.push(g.name === "Gula" ? `gula ${o.name.toLowerCase()}` : o.name);
    } else {
      for (const o of chosen) detail.push(`+${o.name}`);
    }
  }
  return { unit, detail: detail.join(" · "), modifiers };
}

/** Label tombol opsi: "Besar +4rb". */
export const optionLabel = (o: { name: string; priceDelta: number }) => (o.priceDelta ? `${o.name} +${Math.round(o.priceDelta / 1000)}rb` : o.name);
