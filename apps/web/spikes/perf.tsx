/**
 * Spike irisan 0 (hanya dev, tidak masuk build): mengukur waktu dari ketukan produk sampai keranjang
 * tergambar, dengan penulisan ke Dexie (IndexedDB) pada jalur yang sama. Bukan layar produk.
 * Jumlah produk lewat ?n=14 atau ?n=500. Hasil di window.__tapMs (milidetik per ketukan).
 */
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import Dexie, { type Table } from "dexie";

interface Line { pid: number; qty: number }
const db = new Dexie("spike-perf") as Dexie & { cart: Table<Line, number> };
db.version(1).stores({ cart: "pid" });

const n = Number(new URLSearchParams(location.search).get("n") ?? 14);
const products = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Produk ${i + 1}`, price: 10000 + i * 500 }));
declare global { interface Window { __tapMs: number[]; __ready: boolean } }
window.__tapMs = [];

function Spike() {
  const [cart, setCart] = useState<Record<number, number>>({});
  const tap = (pid: number) => {
    const t0 = performance.now();
    const qty = (cart[pid] ?? 0) + 1;
    flushSync(() => setCart((c) => ({ ...c, [pid]: qty })));
    void db.cart.put({ pid, qty }); // tulis lokal tidak menahan penggambaran
    requestAnimationFrame(() => window.__tapMs.push(performance.now() - t0));
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, padding: 12 }}>
      {products.map((p) => (
        <button key={p.id} data-testid={`p${p.id}`} onClick={() => tap(p.id)} style={{ height: 148, textAlign: "left" }}>
          {p.name} · {p.price}
          {cart[p.id] ? <b data-testid={`q${p.id}`}> ×{cart[p.id]}</b> : null}
        </button>
      ))}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Spike />);
window.__ready = true;
