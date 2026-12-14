import { lazy, Suspense, useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type ShiftRow } from "../db/schema";
import { LoginScreen } from "../features/login/LoginScreen";
import { logout } from "../features/login/auth";
import { JualScreen } from "../features/jual/JualScreen";
import { RiwayatScreen } from "../features/riwayat/RiwayatScreen";
import { ShiftScreen } from "../features/shift/ShiftScreen";
import { cashierShiftLine } from "../features/shift/shift";
import { kickSync } from "../sync/runner";
import { apiFor } from "../sync/device";
import { readSettings } from "../features/settings/settings";
import { ToastProvider, useToast } from "../ui/Toast";
import { useNetworkToasts } from "./useNetworkToasts";
import { useViewportWidth } from "../ui/useNow";
import { sizes } from "../design/tokens";
import { Shell } from "./Shell";
import { SessionProvider, useSession } from "./session";

// Layar khusus pemilik dimuat malas (potongan kode terpisah); semuanya tetap di-precache oleh service worker sehingga tetap jalan offline.
const AuditScreen = lazy(() => import("../features/audit/AuditScreen").then((m) => ({ default: m.AuditScreen })));
const MenuScreen = lazy(() => import("../features/menu/MenuScreen").then((m) => ({ default: m.MenuScreen })));
const UsersScreen = lazy(() => import("../features/users/UsersScreen").then((m) => ({ default: m.UsersScreen })));
const OwnerScreen = lazy(() => import("../features/owner/OwnerScreen").then((m) => ({ default: m.OwnerScreen })));
const SettingsScreen = lazy(() => import("../features/settings/SettingsScreen").then((m) => ({ default: m.SettingsScreen })));
const RingkasanScreen = lazy(() => import("../features/ringkasan/RingkasanScreen").then((m) => ({ default: m.RingkasanScreen })));

const WIDE_ONLY = "Gunakan tablet atau layar yang lebih lebar untuk kasir."; // tambahan di luar desain (disetujui)
const NO_SHIFTS: ShiftRow[] = [];

interface Meta {
  tenant?: { name: string };
  outlet?: { timezone: string; registerCount: number };
  register?: { id: string; code: string } | null;
  shopName?: string;
  deviceKind?: "register" | "owner";
}

function Root() {
  const { user, screen, signOut, ready } = useSession();
  const toast = useToast();
  const width = useViewportWidth();
  const meta = useLiveQuery<Meta>(async () => ({
    tenant: (await db.meta.get("tenant"))?.value as Meta["tenant"],
    outlet: (await db.meta.get("outlet"))?.value as Meta["outlet"],
    register: (await db.meta.get("register"))?.value as Meta["register"],
    shopName: (await readSettings())?.shopName,
    deviceKind: ((await db.meta.get("device"))?.value as { kind?: "register" | "owner" } | undefined)?.kind,
  }), []);
  const allOpen = useLiveQuery(() => db.shifts.filter((s) => s.closedAt == null).toArray(), [], NO_SHIFTS);
  // Satu laci satu shift: shift terbuka di laci lain (hasil tarik data) tidak memengaruhi laci ini.
  const registerId = meta?.register?.id;
  const open = useMemo(() => (registerId ? allOpen.filter((s) => s.registerId === registerId) : allOpen), [allOpen, registerId]);
  const pending = useLiveQuery(() => db.transactions.where("sync").equals("pending").count(), [], 0);
  const openIds = useMemo(() => new Set(open.map((s) => s.userId)), [open]);
  useNetworkToasts(pending, toast);

  if (!ready || !meta?.tenant || !meta.outlet) return <div className="h-full" />; // perangkat belum diaktifkan: tidak ada layar di desain
  const tenantName = meta.shopName || meta.tenant.name; // nama gerai dari Pengaturan; nama tenant bila belum pernah diatur
  const { timezone: timeZone, registerCount } = meta.outlet;
  // Perangkat pemilik tidak menarik data transaksi ke lokal (hanya laporan dari server), jadi layar tablet yang membaca data lokal akan kosong.
  // Di perangkat ini layar Pemilik selalu dipakai, di lebar berapa pun.
  const ownerDevice = meta.deviceKind === "owner";
  const narrow = width < sizes.minTabletWidth || ownerDevice;

  const landing = (u: { id: string; role: "owner" | "manager" | "cashier" }) => (u.role !== "cashier" ? "ringkasan" : open.some((s) => s.userId === u.id) ? "jual" : "shift");
  if (!user) return <LoginScreen tenantName={tenantName} timeZone={timeZone} openShiftUserIds={openIds} landing={landing} />;

  const myShift = open.find((s) => s.userId === user.id);
  const otherShift = open.find((s) => s.userId !== user.id);
  const doLogout = async () => {
    await logout(db, user);
    if (user.role !== "cashier") await Promise.race([apiFor(db).authLogout().catch(() => undefined), new Promise((r) => setTimeout(r, 1500))]); // cabut bukti PIN dan langganan push di server
    signOut(user.role === "cashier" && myShift ? `Anda telah keluar. Shift ${user.name} masih berjalan; tutup shift sebelum serah terima.` : "");
    toast("Anda telah keluar.");
    kickSync();
  };
  const shiftLine = user.role === "cashier" ? cashierShiftLine(user, myShift, timeZone) : `Pemilik: ${user.name}`;
  const cashierOnPhone = narrow && user.role === "cashier";

  let body: React.ReactNode = <div data-screen={screen} className="min-h-0 flex-1" />;
  if (cashierOnPhone) body = <p className="p-6 text-muted">{WIDE_ONLY}</p>;
  else if (narrow && user.role !== "cashier") body = ownerDevice && width >= sizes.minTabletWidth ? <div className="mx-auto flex min-h-0 w-full max-w-[520px] flex-1 flex-col"><OwnerScreen timeZone={timeZone} /></div> : <OwnerScreen timeZone={timeZone} />; // perangkat pemilik: satu layar Owner (desain), dipusatkan bila jendela lebar
  else if (screen === "jual" && user.role === "cashier") body = <JualScreen shift={myShift} tenantName={tenantName} timeZone={timeZone} registerCode={meta.register?.code ?? ""} registerCount={registerCount} />;
  else if (screen === "riwayat") body = <RiwayatScreen timeZone={timeZone} tenantName={tenantName} registerCode={meta.register?.code ?? ""} registerCount={registerCount} />;
  else if (screen === "ringkasan" && user.role !== "cashier") body = <RingkasanScreen timeZone={timeZone} />;
  else if (screen === "menu" && user.role === "owner") body = <MenuScreen user={user} />;
  else if (screen === "pengguna" && user.role === "owner") body = <UsersScreen user={user} />;
  else if (screen === "pengaturan" && user.role === "owner") body = <SettingsScreen timeZone={timeZone} />;
  else if (screen === "audit" && user.role !== "cashier") body = <AuditScreen timeZone={timeZone} />;
  else if (screen === "shift") body = <ShiftScreen user={user} registerId={meta.register?.id ?? null} myShift={myShift} otherShift={otherShift} timeZone={timeZone} />;

  return (
    <Shell tenantName={tenantName} timeZone={timeZone} shiftLine={shiftLine} pending={pending} onLogout={doLogout} showNav={!narrow}>
      <Suspense fallback={<div data-screen={screen} className="min-h-0 flex-1" />}>{body}</Suspense>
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
