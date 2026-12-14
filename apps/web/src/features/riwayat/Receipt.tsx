import { formatRupiah } from "@laci/shared";
import type { TxRow } from "../../db/schema";
import type { ReceiptInfo } from "../../printing/receiptText";
import { METHOD_LABEL } from "./filter";

const dashed = <div className="border-t border-dashed border-ink" />;

/** "11/12/2026 14:52" seperti di desain. */
export function receiptTime(ms: number, timeZone: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** Tampilan struk 300 px bergaya struk termal (Main.dc.html). */
export function Receipt({ tx, label, tenantName, timeZone, info }: { tx: TxRow; label: string; tenantName: string; timeZone: string; info?: ReceiptInfo }) {
  return (
    <div className="box-border flex w-[300px] flex-col gap-1.5 overflow-auto bg-white px-[18px] py-5 font-mono text-[13px] leading-normal text-ink">
      <div className="text-center text-[15px] font-bold">{tenantName.toUpperCase()}</div>
      {info?.address && <div className="text-center text-xs">{info.address}</div>}
      {info?.phone && <div className="text-center text-xs">Telp {info.phone}</div>}
      {dashed}
      <div className="flex justify-between">
        <span>{label}</span>
        <span>{receiptTime(tx.createdAt, timeZone)}</span>
      </div>
      <div>Kasir: {tx.cashierName}</div>
      {dashed}
      {tx.items.map((i) => (
        <div key={i.id}>
          <div>{i.name}</div>
          <div className="flex justify-between">
            <span>
              {i.qty} x {formatRupiah(i.unitPrice)}
            </span>
            <span>{formatRupiah(i.lineTotal)}</span>
          </div>
        </div>
      ))}
      {dashed}
      <div className="flex justify-between text-[15px] font-bold">
        <span>TOTAL</span>
        <span>{formatRupiah(tx.total)}</span>
      </div>
      <div className="flex justify-between">
        <span>Bayar</span>
        <span>{METHOD_LABEL[tx.method].toUpperCase()}</span>
      </div>
      {tx.reference && <div>Ref: {tx.reference}</div>}
      {tx.status === "void" && <div className="border border-danger p-0.5 text-center font-bold text-danger">*** VOID ***</div>}
      {dashed}
      {(info ? info.footer : "Terima kasih") && <div className="text-center">{info ? info.footer : "Terima kasih"}</div>}
    </div>
  );
}
