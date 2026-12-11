import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { LoginScreen } from "../features/login/LoginScreen";
import { logout } from "../features/login/auth";
import { ToastProvider, useToast } from "../ui/Toast";
import { useViewportWidth } from "../ui/useNow";
import { sizes } from "../design/tokens";
import { Shell } from "./Shell";
import { SessionProvider, useSession } from "./session";

const WIDE_ONLY = "Gunakan tablet atau layar yang lebih lebar untuk kasir."; // tambahan di luar desain (disetujui)
const NO_SHIFTS = new Set<string>(); // diisi irisan 3 (shift)

function Root() {
  const { user, screen, signOut } = useSession();
  const toast = useToast();
  const width = useViewportWidth();
  const meta = useLiveQuery(async () => ({ tenant: (await db.meta.get("tenant"))?.value as { name: string } | undefined, outlet: (await db.meta.get("outlet"))?.value as { timezone: string } | undefined }), []);
  if (!meta?.tenant || !meta.outlet) return <div className="h-full" />; // perangkat belum diaktifkan: tidak ada layar di desain
  const { name: tenantName } = meta.tenant;
  const timeZone = meta.outlet.timezone;
  const narrow = width < sizes.minTabletWidth;

  if (!user) return <LoginScreen tenantName={tenantName} timeZone={timeZone} openShiftUserIds={NO_SHIFTS} landing={(u) => (u.role === "cashier" ? "shift" : "ringkasan")} />;

  const doLogout = async () => {
    await logout(db, user);
    signOut();
    toast("Anda telah keluar.");
  };
  const shiftLine = user.role === "cashier" ? `Kasir: ${user.name} · Shift belum dibuka` : `Pemilik: ${user.name}`;
  const cashierOnPhone = narrow && user.role === "cashier";
  return (
    <Shell tenantName={tenantName} timeZone={timeZone} shiftLine={shiftLine} onLogout={doLogout} showNav={!narrow}>
      {cashierOnPhone ? <p className="p-6 text-muted">{WIDE_ONLY}</p> : <div data-screen={screen} className="min-h-0 flex-1" />}
    </Shell>
  );
}

export function App() {
  return (
    <SessionProvider>
      <ToastProvider>
        <Root />
      </ToastProvider>
    </SessionProvider>
  );
}
