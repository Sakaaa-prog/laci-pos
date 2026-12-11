import type { TxRow } from "../../db/schema";
import { itemSummary } from "./filter";

/** Status void dan alasannya (baris tersendiri di atas daftar item), atau null bila transaksi biasa. */
export function voidTag(t: Pick<TxRow, "status">, pendingReason: string | null): { text: string; color: string } | null {
  if (t.status === "void") return { text: "Void disetujui", color: "#A3231B" };
  if (pendingReason !== null) return { text: `Void menunggu persetujuan · Alasan: ${pendingReason}`, color: "#7A4300" };
  return null;
}

/** Kolom Item di Riwayat: tidak dipotong; status void dan alasan di baris tersendiri; teks apa adanya (Main.dc.html). */
export function ItemsCell({ tx, pendingReason }: { tx: TxRow; pendingReason: string | null }) {
  const tag = voidTag(tx, pendingReason);
  return (
    <div data-testid="items-cell" className="flex min-w-0 flex-col gap-0.5 py-1.5">
      {tag && (
        <span data-testid="void-tag" className="text-xs font-bold [overflow-wrap:anywhere]" style={{ color: tag.color }}>
          {tag.text}
        </span>
      )}
      <span data-testid="items-text" className="leading-[1.35] [overflow-wrap:anywhere]">
        {itemSummary(tx)}
      </span>
    </div>
  );
}
