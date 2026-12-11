import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { cartTotals, formatRupiah } from "@laci/shared";
import { db, type ShiftRow, type TxRow } from "../../db/schema";
import { useSession } from "../../app/session";
import { useToast } from "../../ui/Toast";
import { kickSync } from "../../sync/runner";
import { addLine, cartCount, changeQty, type CartLine, type ModifierGroupView } from "./cart";
import { DoneDialog } from "./DoneDialog";
import { styleFor } from "./icons";
import { ModifierSheet } from "./ModifierSheet";
import { PayDialog } from "./PayDialog";
import { createSale, receiptLabel } from "./sales";

/** Layar Jual: grid produk di kiri, keranjang 392 px di kanan (Main.dc.html). */
export function JualScreen({ shift, timeZone, registerCode, registerCount }: { shift: ShiftRow | undefined; timeZone: string; registerCode: string; registerCount: number }) {
  const { user, cart, setCart } = useSession();
  const toast = useToast();
  const data = useLiveQuery(async () => {
    const [categories, products, groups, options, links] = await Promise.all([db.categories.orderBy("sort").toArray(), db.products.orderBy("sort").toArray(), db.modifierGroups.orderBy("sort").toArray(), db.modifierOptions.toArray(), db.productModifierGroups.toArray()]);
    return { categories, products, groups, options, links };
  }, []);
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState<TxRow | null>(null);
  if (!data || !user) return null;

  const catName = new Map(data.categories.map((c) => [c.id, c.name]));
  const groupsOf = (productId: string): ModifierGroupView[] =>
    data.links
      .filter((l) => l.productId === productId)
      .map((l) => data.groups.find((g) => g.id === l.groupId))
      .filter((g): g is NonNullable<typeof g> => !!g)
      .sort((a, b) => a.sort - b.sort)
      .map((g) => ({ ...g, options: data.options.filter((o) => o.groupId === g.id).sort((a, b) => a.sort - b.sort) }));
  const inCart = new Map<string, number>();
  for (const l of cart) inCart.set(l.productId, (inCart.get(l.productId) ?? 0) + l.qty);
  const totals = cartTotals(cart.map((l) => ({ unitPrice: l.unit, qty: l.qty })), 0);
  const empty = cart.length === 0;
  const sheetProduct = data.products.find((p) => p.id === sheetFor);

  const tap = (p: (typeof data.products)[number]) => {
    if (groupsOf(p.id).length) setSheetFor(p.id);
    else setCart(addLine(cart, { productId: p.id, name: p.name, detail: "", unit: p.price, cost: p.cost, modifiers: [] }));
  };
  const change = (key: string, delta: number) => {
    const r = changeQty(cart, key, delta);
    setCart(r.cart);
    if (r.removed) {
      const removed = r.removed;
      toast(`${removed.name} dihapus dari pesanan`, () => setCart((c: CartLine[]) => [...c, removed]));
    }
  };

  return (
    <div className="flex min-h-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col gap-3.5 px-6 py-5">
        <div className="grid min-h-0 flex-1 grid-cols-4 content-start gap-3 overflow-auto p-0.5">
          {data.products.map((p) => {
            const st = styleFor(catName.get(p.categoryId) ?? "");
            const q = inCart.get(p.id);
            return (
              <button key={p.id} onClick={() => tap(p)} className={`tile relative box-border flex h-[148px] flex-col overflow-hidden rounded-xl border bg-white text-left ${q ? "border-accent" : "border-line"}`}>
                <span className="flex h-[68px] flex-none items-center justify-center" style={{ background: st.tint, color: st.ink }}>
                  {st.icon}
                </span>
                <span className="flex flex-1 flex-col justify-between px-3 py-2.5">
                  <span className="text-sm font-semibold">{p.name}</span>
                  <span className="num text-sm">{formatRupiah(p.price)}</span>
                </span>
                {q ? <span className="num absolute top-2 right-2 box-border flex h-6 min-w-6 items-center justify-center rounded-xl bg-accent px-1 text-[13px] font-bold text-white">×{q}</span> : null}
              </button>
            );
          })}
        </div>
      </section>

      <aside className="flex w-[392px] flex-none flex-col border-l border-line bg-white">
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-3">
          <div className="font-display text-lg font-bold">
            Pesanan <span className="num font-sans text-sm font-medium text-muted">{cartCount(cart) ? `· ${cartCount(cart)} item` : ""}</span>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-5">
          {empty && (
            <div className="py-8 text-center text-muted">
              Keranjang kosong.
              <br />
              Pilih produk untuk memulai pesanan.
            </div>
          )}
          {cart.map((l) => (
            <div key={l.key} className="flex items-center gap-2 border-b border-line-faint py-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{l.name}</div>
                <div className="text-[13px] text-muted">{l.detail}</div>
                <div className="num mt-0.5 text-sm">{formatRupiah(l.unit * l.qty)}</div>
              </div>
              <div className="flex items-center">
                <button aria-label="Kurangi" onClick={() => change(l.key, -1)} className="h-11 w-11 rounded-l-[10px] border border-control text-xl">
                  −
                </button>
                <div className="num box-border flex h-11 w-9 items-center justify-center border-y border-control font-bold">{l.qty}</div>
                <button aria-label="Tambah" onClick={() => change(l.key, 1)} className="h-11 w-11 rounded-r-[10px] border border-control text-xl">
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2 border-t border-line-soft px-5 pt-3.5 pb-4">
          <div className="flex justify-between text-sm text-muted">
            <span>Subtotal</span>
            <span className="num">{formatRupiah(totals.subtotal)}</span>
          </div>
          <div className="mt-0.5 flex items-baseline justify-between">
            <span className="font-semibold">Total</span>
            <span className="num font-display text-3xl font-bold">{formatRupiah(totals.total)}</span>
          </div>
          <button disabled={empty || !shift} onClick={() => setPaying(true)} className="h-14 rounded-xl bg-accent text-[17px] font-bold text-white">
            {!shift ? "Buka shift terlebih dahulu" : empty ? "Bayar" : `Bayar ${formatRupiah(totals.total)}`}
          </button>
        </div>
      </aside>

      {sheetProduct && (
        <ModifierSheet
          product={sheetProduct}
          groups={groupsOf(sheetProduct.id)}
          onClose={() => setSheetFor(null)}
          onAdd={(line) => {
            setCart(addLine(cart, line));
            setSheetFor(null);
          }}
        />
      )}
      {paying && shift && (
        <PayDialog
          total={totals.total}
          onClose={() => setPaying(false)}
          onConfirm={async (p) => {
            const tx = await createSale(db, { shift, cashier: user, cart, discountPercent: 0, payment: p });
            kickSync();
            setCart([]);
            setPaying(false);
            setDone(tx);
          }}
        />
      )}
      {done && <DoneDialog tx={done} label={receiptLabel(done.receiptNo, registerCode, registerCount)} timeZone={timeZone} onNew={() => setDone(null)} />}
    </div>
  );
}
