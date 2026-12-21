import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { parseDiscountPercent } from "@laci/shared";
import { addLine, cartTotals, changeQty, formatRupiah, type CartLine, type PayMethod } from "./demo";

export const BASE_NUMBER = 42;
export const BASE_OMZET = 1_240_000;
export const BASE_CASH = 1_235_000;

type VoidStep = 0 | 1 | 2;

/** Satu keadaan demo dipakai semua pratinjau supaya keranjang, struk, kas, dan void selalu sinkron. */
function useDemoState() {
  const [cart, setCart] = useState<CartLine[]>([]);
  const [method, setMethod] = useState<PayMethod>("tunai");
  const [disc, setDisc] = useState("");
  const [number, setNumber] = useState(BASE_NUMBER);
  const [paid, setPaid] = useState(0);
  const [cashSales, setCashSales] = useState(0);
  const [offline, setOffline] = useState(false);
  const [queue, setQueue] = useState(0);
  const [note, setNote] = useState("");
  const [voidStep, setVoidStep] = useState<VoidStep>(0);
  const [paper, setPaper] = useState<58 | 80>(58);
  const [counted, setCounted] = useState("1230000");
  const [closed, setClosed] = useState(false);

  const discountPercent = parseDiscountPercent(disc);
  const totals = cartTotals(cart.map((l) => ({ unitPrice: l.unit, qty: l.qty })), discountPercent);

  const add = useCallback((line: Omit<CartLine, "qty" | "key">) => { setCart((c) => addLine(c, line)); setNote(""); }, []);
  const change = useCallback((key: string, d: number) => setCart((c) => changeQty(c, key, d).cart), []);
  const clear = useCallback(() => setCart([]), []);

  const pay = () => {
    if (!cart.length) return;
    const tag = `#${String(number).padStart(4, "0")}`;
    setNote(offline ? `Penjualan ${tag} tersimpan di tablet. Menunggu internet untuk dikirim.` : `Penjualan ${tag} tersimpan dan terkirim ke server.`);
    if (offline) setQueue((q) => q + 1);
    setPaid((p) => p + totals.total);
    if (method === "tunai") setCashSales((c) => c + totals.total);
    setNumber((n) => n + 1);
    setCart([]);
    setDisc("");
  };
  const toggleNet = () => {
    if (offline && queue > 0) setNote(`${queue} penjualan berhasil disinkronkan ke server.`);
    if (offline) setQueue(0);
    setOffline(!offline);
  };
  const resetShift = () => { setVoidStep(0); setClosed(false); };

  return useMemo(
    () => ({ cart, method, setMethod, disc, setDisc, number, sold: number - BASE_NUMBER, omzet: BASE_OMZET + paid, expectedCash: BASE_CASH + cashSales, offline, queue, note, totals, discountPercent, voidStep, setVoidStep, paper, setPaper, counted, setCounted, closed, setClosed, add, change, clear, pay, toggleNet, resetShift }),
    [cart, method, disc, number, paid, cashSales, offline, queue, note, voidStep, paper, counted, closed],
  );
}

type Demo = ReturnType<typeof useDemoState>;
const Ctx = createContext<Demo | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={useDemoState()}>{children}</Ctx.Provider>;
}
export const useDemo = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("DemoProvider hilang");
  return v;
};
export const rp = formatRupiah;
