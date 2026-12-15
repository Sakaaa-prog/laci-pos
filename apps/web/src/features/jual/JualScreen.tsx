import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { cartTotals, formatRupiah, parseDiscountPercent } from "@laci/shared";
import { db, type ShiftRow, type TxRow } from "../../db/schema";
import { useSession } from "../../app/session";
import { useToast } from "../../ui/Toast";
import { kickSync } from "../../sync/runner";
import { addLine, cartCount, changeQty, type CartLine, type ModifierGroupView } from "./cart";
import { DoneDialog } from "./DoneDialog";
import { styleFor } from "./icons";
import { mediaSrc } from "../menu/media";
import { ModifierSheet } from "./ModifierSheet";
import { PayDialog } from "./PayDialog";
import { createSale, isStorageFull, receiptLabel, SALE_NOT_SAVED, SALE_STORAGE_FULL } from "./sales";

/** Layar Jual: grid produk di kiri, keranjang 392 px di kanan (Main.dc.html). */
export function JualScreen({ shift, tenantName, timeZone, registerCode, registerCount }: { shift: ShiftRow | undefined; tenantName: string; timeZone: string; registerCode: string; registerCount: number }) {
  const { user, cart, setCart, disc, setDisc, held, setHeld } = useSession();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("Semua");
  const [photos, setPhotos] = useState(true);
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
  const needle = q.trim().toLowerCase();
  const shown = data.products.filter((p) => (cat === "Semua" || catName.get(p.categoryId) === cat) && (!needle || p.name.toLowerCase().includes(needle) || p.barcode === q.trim() || p.sku?.toLowerCase() === needle));
  const inCart = new Map<string, number>();
  for (const l of cart) inCart.set(l.productId, (inCart.get(l.productId) ?? 0) + l.qty);
  const totals = cartTotals(cart.map((l) => ({ unitPrice: l.unit, qty: l.qty })), disc);
  const empty = cart.length === 0;
  const sheetProduct = data.products.find((p) => p.id === sheetFor);

  const tap = (p: (typeof data.products)[number]) => {
    if (groupsOf(p.id).length) setSheetFor(p.id);
    else setCart(addLine(cart, { productId: p.id, name: p.name, detail: "", unit: p.price, modifiers: [] }));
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
        <div className="flex gap-2.5">
          <input
            aria-label="Cari produk atau pindai barcode"
            placeholder="Cari produk atau pindai barcode"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              // Pemindai fisik mengetik barcode lalu Enter: bila cocok persis, langsung masuk keranjang.
              const hit = e.key === "Enter" && q.trim() ? data.products.find((p) => p.barcode === q.trim()) : undefined;
              if (hit) {
                tap(hit);
                setQ("");
              }
            }}
            className="box-border h-12 min-w-0 flex-1 rounded-[10px] border border-control bg-white px-4 text-ink"
          />
          <button aria-pressed={photos} onClick={() => setPhotos(!photos)} className={`h-12 rounded-[10px] border px-4 text-sm font-semibold ${photos ? "border-accent bg-accent-soft text-accent-ink" : "border-control bg-white text-ink"}`}>
            {photos ? "Tampilan dengan foto" : "Tampilan ringkas"}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {["Semua", ...data.categories.map((c) => c.name)].map((c) => (
            <button key={c} aria-pressed={cat === c} onClick={() => setCat(c)} className={`h-11 rounded-[22px] border px-[18px] text-sm font-semibold ${cat === c ? "border-accent bg-accent-soft text-accent-ink" : "border-control bg-white text-ink"}`}>
              {c}
            </button>
          ))}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-4 content-start gap-3 overflow-auto p-0.5">
          {shown.map((p) => {
            const st = styleFor(catName.get(p.categoryId) ?? "");
            const n = inCart.get(p.id);
            return (
              <button key={p.id} onClick={() => tap(p)} className={`tile relative box-border flex flex-col overflow-hidden rounded-xl border bg-white text-left ${photos ? "h-[148px]" : "h-[84px]"} ${n ? "border-accent" : "border-line"}`}>
                {photos && (
                  <span className="flex h-[68px] flex-none items-center justify-center overflow-hidden" style={{ background: st.tint, color: st.ink }}>
                    {p.photoUrl ? <img src={mediaSrc(p.photoUrl)} alt="" className="block h-full w-full object-cover" /> : st.icon}
                  </span>
                )}
                <span className="flex flex-1 flex-col justify-between px-3 py-2.5">
                  <span className="text-sm font-semibold" style={{ paddingRight: n && !photos ? 28 : 0 }}>
                    {p.name}
                  </span>
                  <span className="num text-sm">{formatRupiah(p.price)}</span>
                </span>
                {n ? <span className="num absolute top-2 right-2 box-border flex h-6 min-w-6 items-center justify-center rounded-xl bg-accent px-1 text-[13px] font-bold text-white">×{n}</span> : null}
              </button>
            );
          })}
          {shown.length === 0 && <div className="col-span-full py-6 text-muted">Produk tidak ditemukan. Ubah kata kunci atau pilih kategori Semua.</div>}
        </div>
      </section>

      <aside className="flex w-[392px] flex-none flex-col border-l border-line bg-white">
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-3">
          <div className="font-display text-lg font-bold">
            Pesanan <span className="num font-sans text-sm font-medium text-muted">{cartCount(cart) ? `· ${cartCount(cart)} item` : ""}</span>
          </div>
          <button
            disabled={empty}
            onClick={() => {
              setHeld([...held, cart]);
              setCart([]);
              setDisc(0);
              toast("Pesanan ditahan. Dapat dipanggil kembali dari Antrean.");
            }}
            className="ghost h-11 rounded-[10px] border border-control px-3.5 text-sm font-semibold"
          >
            Tahan pesanan
          </button>
        </div>
        {held.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line-soft bg-[#F6F8F7] px-5 py-2.5">
            <span className="text-[13px] text-muted">Antrean:</span>
            {held.map((h, i) => (
              <button
                key={i}
                onClick={() => {
                  const back = held[i]!;
                  setHeld(empty ? held.filter((_, j) => j !== i) : held.map((x, j) => (j === i ? cart : x)));
                  setCart(back);
                }}
                className="h-11 rounded-[10px] border border-control bg-white px-3 text-[13px] font-semibold"
              >
                #{i + 1} · {cartCount(h)} item
              </button>
            ))}
          </div>
        )}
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
          {totals.discount > 0 && (
            <div className="flex justify-between text-sm text-[#0B5B42]">
              <span>Diskon {disc}%</span>
              <span className="num">-{formatRupiah(totals.discount)}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="disc" className="text-sm font-semibold">
              Diskon
            </label>
            <div className="flex items-center gap-2">
              <input
                id="disc"
                aria-label="Diskon dalam persen"
                inputMode="numeric"
                placeholder="0"
                value={disc ? String(disc) : ""}
                onChange={(e) => setDisc(parseDiscountPercent(e.target.value))}
                disabled={empty}
                className="num box-border h-11 w-24 rounded-[10px] border border-control bg-white px-3 text-right text-ink"
              />
              <span className="font-semibold text-muted">%</span>
            </div>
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
            let tx;
            try {
              tx = await createSale(db, { shift, cashier: user, cart, discountPercent: disc, payment: p });
            } catch (e) {
              // Penyimpanan penuh atau galat IndexedDB: keranjang dan dialog bayar dibiarkan agar pesanan tidak hilang.
              toast(isStorageFull(e) ? SALE_STORAGE_FULL : SALE_NOT_SAVED);
              return;
            }
            kickSync();
            setCart([]);
            setDisc(0);
            setPaying(false);
            setDone(tx);
          }}
        />
      )}
      {done && <DoneDialog tx={done} label={receiptLabel(done.receiptNo, registerCode, registerCount)} tenantName={tenantName} timeZone={timeZone} onNew={() => setDone(null)} />}
    </div>
  );
}
