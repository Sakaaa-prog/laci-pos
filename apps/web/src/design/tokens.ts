/**
 * Token desain, diambil dari docs/design/Main.dc.html dan Owner.dc.html.
 * Nilai ini harus sama dengan blok @theme di src/index.css (dijaga oleh tokens.test.ts).
 */
export const colors = {
  ink: "#1B2421", // teks utama, navigasi, kartu omzet
  muted: "#55625C", // teks sekunder
  bg: "#EEF0EE", // latar aplikasi
  surface: "#FFFFFF",
  surfaceAlt: "#F6F8F7",
  chip: "#F2F5F3",
  line: "#D5DBD7", // garis kartu
  lineSoft: "#E3E8E5",
  lineFaint: "#EEF0EE",
  control: "#C3CBC6", // garis tombol dan input
  accent: "#0B6E4F", // aksi utama
  accentSoft: "#DCEFE8",
  accentInk: "#0B5B42",
  danger: "#A3231B",
  dangerSoft: "#FBE3E1",
  warn: "#7A4300",
  warnSoft: "#FBEBD0",
  warnDot: "#B45309",
  navMuted: "#C9D3CE",
  chartBar: "#5F8F7E",
} as const;

export const fonts = {
  body: "Inter, system-ui, sans-serif",
  display: "'Space Grotesk', sans-serif",
} as const;

/** Ukuran tetap dari desain (px). */
export const sizes = {
  touch: 44, // target sentuh minimal
  input: 48,
  pay: 56,
  nav: 88,
  navButton: 72,
  header: 64,
  cart: 392,
  receipt: 300,
  minTabletWidth: 768,
} as const;

export const radii = { control: 10, card: 12, dialog: 16, chip: 22 } as const;
