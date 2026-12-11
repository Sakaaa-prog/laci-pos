import { createContext, useContext, useState, type ReactNode } from "react";
import type { UserSnapshot } from "@laci/shared";

export type Screen = "jual" | "riwayat" | "shift" | "ringkasan" | "audit";

interface Session {
  user: UserSnapshot | null;
  screen: Screen;
  /** Catatan hijau di layar masuk (mis. setelah tutup shift). */
  notice: string;
  signIn(user: UserSnapshot, screen: Screen): void;
  signOut(notice?: string): void;
  go(screen: Screen): void;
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
  const value: Session = {
    user,
    screen,
    notice,
    signIn: (u, s) => {
      setUser(u);
      setScreen(s);
      setNotice("");
    },
    signOut: (n = "") => {
      setUser(null);
      setNotice(n);
    },
    go: setScreen,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
