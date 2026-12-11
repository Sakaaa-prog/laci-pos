import { useConnectivity } from "../sync/connectivity";

/** Pil status jaringan di bilah atas. Jumlah tertunda diisi mesin sinkronisasi pada irisan 4. */
export function NetStatus({ pending = 0 }: { pending?: number }) {
  const online = useConnectivity();
  const cls = online ? "bg-accent-soft text-accent-ink" : "bg-warn-soft text-warn";
  return (
    <div className={`flex h-11 items-center gap-2 rounded-[22px] px-4 text-sm font-semibold ${cls}`}>
      <span className={`h-2.5 w-2.5 rounded-full ${online ? "bg-accent" : "bg-warn-dot"}`} />
      {online ? "Online" : `Offline${pending ? ` · ${pending} tertunda` : ""}`}
    </div>
  );
}
