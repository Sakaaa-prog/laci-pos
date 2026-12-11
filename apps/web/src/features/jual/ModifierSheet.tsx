import { useState } from "react";
import { formatRupiah } from "@laci/shared";
import { defaultSelection, optionLabel, resolveSelection, toggleOption, type CartLine, type ModifierGroupView } from "./cart";

/** Lembar pilihan satu langkah (Ukuran, Gula, Tambahan) sesuai desain. */
export function ModifierSheet({ product, groups, onClose, onAdd }: { product: { id: string; name: string; price: number; cost: number }; groups: ModifierGroupView[]; onClose: () => void; onAdd: (line: Omit<CartLine, "qty" | "key">) => void }) {
  const [sel, setSel] = useState(() => defaultSelection(groups));
  const r = resolveSelection(product.price, groups, sel);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center">
      <button aria-label="Tutup pilihan" onClick={onClose} className="absolute inset-0 bg-[rgba(27,36,33,.5)]" />
      <div role="dialog" aria-label="Pilihan produk" className="relative flex w-[480px] flex-col gap-4 rounded-2xl bg-white p-6">
        <div className="font-display text-[22px] font-bold">{product.name}</div>
        {groups.map((g) => (
          <div key={g.id}>
            <div className="mb-2 text-[13px] font-semibold text-muted">{g.name}</div>
            <div className="flex gap-2">
              {g.options.map((o) => {
                const on = (sel[g.id] ?? []).includes(o.id);
                return (
                  <button
                    key={o.id}
                    aria-pressed={on}
                    onClick={() => setSel(toggleOption(groups, sel, g.id, o.id))}
                    className={`h-12 flex-1 rounded-[10px] border font-semibold ${on ? "border-accent bg-accent-soft text-accent-ink" : "border-control bg-white text-ink"}`}
                  >
                    {optionLabel(o)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="mt-1 flex gap-2.5">
          <button onClick={onClose} className="ghost h-[52px] w-[120px] rounded-xl border border-control font-semibold">
            Batal
          </button>
          <button onClick={() => onAdd({ productId: product.id, name: product.name, detail: r.detail, unit: r.unit, cost: product.cost, modifiers: r.modifiers })} className="h-[52px] flex-1 rounded-xl bg-accent text-base font-bold text-white">
            Tambah · {formatRupiah(r.unit)}
          </button>
        </div>
      </div>
    </div>
  );
}
