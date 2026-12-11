import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { UserSnapshot } from "@laci/shared";
import type { CartLine } from "../features/jual/cart";
import { clearOwnerAuth, onOwnerAuthExpired } from "../sync/ownerSession";

/** Teks baru (disetujui, ARCHITECTURE 9.3): token bukti PIN pemilik habis atau ditolak server. */
export const OWNER_SESSION_ENDED = "Sesi pemilik berakhir. Masuk kembali dengan PIN.";

export type Screen = "jual" | "riwayat" | "shift" | "ringkasan" | "menu" | "audit";

interface Session {
  user: UserSnapshot | null;
  screen: Screen;
  /** Catatan hijau di layar masuk (mis. setelah tutup shift). */
  notice: string;
  signIn(user: UserSnapshot, screen: Screen): void;
  signOut(notice?: string): void;
  go(screen: Screen): void;
  /** Keranjang dikosongkan saat login dan logout (sesuai desain). */
  cart: CartLine[];
  setCart: Dispatch<SetStateAction<CartLine[]>>;
  /** Diskon keranjang (0 atau 10) dan antrean pesanan ditahan; ikut dikosongkan saat login dan logout. */
  disc: number;
  setDisc: Dispatch<SetStateAction<number>>;
  held: CartLine[][];
  setHeld: Dispatch<SetStateAction<CartLine[][]>>;
}

const Ctx = createContext<Session | null>(null);
export const useSession = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("SessionProvider tidak ada");
  return s;
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSnapshot | null>(null);
  const [screen, setScreen] = useState<Screen>("jual");
  const [notice, setNotice] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [disc, setDisc] = useState(0);
  const [held, setHeld] = useState<CartLine[][]>([]);
  const reset = () => {
    setCart([]);
    setDisc(0);
    setHeld([]);
  };
  // Server menolak bukti PIN (kedaluwarsa atau dicabut): kembali ke layar masuk.
  useEffect(
    () =>
      onOwnerAuthExpired(() => {
        setUser(null);
        setCart([]);
        setDisc(0);
        setHeld([]);
        setNotice(OWNER_SESSION_ENDED);
      }),
    [],
  );
  const value: Session = {
    user,
    screen,
    notice,
    signIn: (u, s) => {
      setUser(u);
      reset();
      setScreen(s);
      setNotice("");
    },
    signOut: (n = "") => {
      clearOwnerAuth();
      setUser(null);
      reset();
      setNotice(n);
    },
    go: setScreen,
    cart,
    setCart,
    disc,
    setDisc,
    held,
    setHeld,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
