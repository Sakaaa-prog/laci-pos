import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { UserSnapshot } from "@laci/shared";
import type { CartLine } from "../features/jual/cart";
import { db } from "../db/schema";
import { clearOwnerAuth, onOwnerAuthExpired } from "../sync/ownerSession";
import { clearSession, restoreSession, saveSession } from "./sessionStore";

/** Teks baru (disetujui, ARCHITECTURE 9.3): token bukti PIN pemilik habis atau ditolak server. */
export const OWNER_SESSION_ENDED = "Sesi pemilik berakhir. Masuk kembali dengan PIN.";

export type Screen = "beranda" | "jual" | "riwayat" | "shift" | "ringkasan" | "menu" | "pengguna" | "pengaturan" | "audit";

interface Session {
  /** false selama sesi kasir tersimpan masih dipulihkan saat aplikasi dibuka (hindari kilatan layar masuk). */
  ready: boolean;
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
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [disc, setDisc] = useState(0);
  const [held, setHeld] = useState<CartLine[][]>([]);
  const reset = () => {
    setCart([]);
    setDisc(0);
    setHeld([]);
  };
  // Muat ulang halaman (ganti mode desktop/mobile, pembaruan PWA): kasir yang shiftnya masih berjalan tetap masuk.
  useEffect(() => {
    let cancelled = false;
    void restoreSession(db)
      .catch(() => null)
      .then((r) => {
        if (cancelled) return;
        if (r) {
          setUser(r.user);
          setScreen(r.screen);
        }
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (ready && user) saveSession(user, screen);
  }, [ready, user, screen]);
  // Server menolak bukti PIN (kedaluwarsa atau dicabut): kembali ke layar masuk.
  useEffect(
    () =>
      onOwnerAuthExpired(() => {
        clearSession();
        setUser(null);
        setCart([]);
        setDisc(0);
        setHeld([]);
        setNotice(OWNER_SESSION_ENDED);
      }),
    [],
  );
  const value: Session = {
    ready,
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
      clearSession();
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
