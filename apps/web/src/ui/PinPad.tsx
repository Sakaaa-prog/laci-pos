const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Hapus", "0", "Kosongkan"] as const;

export function PinDots({ length }: { length: number }) {
  return (
    <div role="img" className="flex h-5 items-center gap-3" aria-label={`${length} dari 4 digit`}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={`box-border block h-3.5 w-3.5 rounded-[7px] border-2 border-ink ${i < length ? "bg-ink" : "bg-transparent"}`} />
      ))}
    </div>
  );
}

/** Tombol angka PIN. `wide` = tata letak 6 kolom di dialog void; `fluid` = 3 kolom selebar wadah di lembar PIN HP pemilik; bawaan 3 kolom 76 px di layar masuk. */
export function PinPad({ onKey, disabled = false, wide = false, fluid = false }: { onKey: (k: (typeof KEYS)[number]) => void; disabled?: boolean; wide?: boolean; fluid?: boolean }) {
  return (
    <div data-pinpad="" className={fluid ? "grid w-full grid-cols-[repeat(3,minmax(0,1fr))] gap-2" : wide ? "grid w-full grid-cols-6 gap-2" : "grid grid-cols-[repeat(3,76px)] gap-2"}>
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          className={`ghost border border-control bg-white font-semibold ${fluid ? "h-[52px]" : wide ? "h-11" : "h-14"} rounded-[10px] disabled:cursor-not-allowed disabled:border-transparent disabled:bg-[#d9d9d9] disabled:text-[#8a8a8a] ${k.length > 1 ? (fluid ? "text-[13px]" : "text-xs") : "text-[20px]"}`}
          disabled={disabled}
          onClick={() => onKey(k)}
        >
          {k}
        </button>
      ))}
    </div>
  );
}
