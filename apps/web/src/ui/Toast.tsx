import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

interface ToastState {
  msg: string;
  undo?: () => void;
}
const Ctx = createContext<(msg: string, undo?: () => void) => void>(() => {});
export const useToast = () => useContext(Ctx);

/** Toast bawah-tengah dari desain: 4,5 detik, tombol "Urungkan" bila ada aksi urung. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const show = useCallback((msg: string, undo?: () => void) => {
    setT({ msg, undo });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setT(null), 4500);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {t && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex min-h-12 w-max max-w-[min(760px,calc(100vw-32px))] -translate-x-1/2 items-center gap-3 rounded-xl bg-ink py-1.5 pr-2 pl-[18px] text-white shadow-[0_6px_20px_rgba(0,0,0,.25)]">
          <span className="text-sm font-medium">{t.msg}</span>
          {t.undo && (
            <button
              onClick={() => {
                t.undo?.();
                setT(null);
              }}
              className="h-11 rounded-lg px-3.5 text-sm font-bold text-[#8FE0BF]"
            >
              Urungkan
            </button>
          )}
        </div>
      )}
    </Ctx.Provider>
  );
}
