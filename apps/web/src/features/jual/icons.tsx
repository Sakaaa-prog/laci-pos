const wrap = (children: React.ReactNode) => (
  <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

/** Ikon dan warna tile per kategori (dari desain). Kategori lain memakai gaya Kopi. */
export const CATEGORY_STYLE: Record<string, { tint: string; ink: string; icon: React.ReactNode }> = {
  Kopi: { tint: "#E6DFD5", ink: "#54463A", icon: wrap(<path d="M5 9h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V9zM17 11h1.5a2.5 2.5 0 0 1 0 5H17M9 3.5v2M13 3.5v2" />) },
  "Non-kopi": { tint: "#D9E8E2", ink: "#1F5E4B", icon: wrap(<path d="M7 4h10l-1.2 16H8.2L7 4zM7.6 10h8.8M13 4l2-2" />) },
  Makanan: { tint: "#EBE0D0", ink: "#6A4B25", icon: wrap(<path d="M3 12h18a9 9 0 0 1-18 0zM8 8c0-1.6 1-1.6 1-3.2M12 8c0-1.6 1-1.6 1-3.2M16 8c0-1.6 1-1.6 1-3.2" />) },
  Camilan: { tint: "#E5E7D3", ink: "#4D5326", icon: wrap(<path d="M6 10h12l-1.5 10h-9L6 10zM8.5 10V5M12 10V3.5M15.5 10V5" />) },
};
export const styleFor = (category: string) => CATEGORY_STYLE[category] ?? CATEGORY_STYLE.Kopi!;
