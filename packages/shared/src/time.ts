const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

function parts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(String(p.weekday));
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day), weekday: wd, hour: Number(p.hour) % 24, minute: Number(p.minute) };
}

/** Menit sejak tengah malam di zona waktu outlet. */
export function minuteOfDay(date: Date, timeZone: string): number {
  const p = parts(date, timeZone);
  return p.hour * 60 + p.minute;
}

/** "HH:MM" di zona waktu outlet. */
export function formatClock(date: Date, timeZone: string): string {
  const p = parts(date, timeZone);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

/** Format bilah atas desain: "Jum 11 Des 2026 · 14:52". */
export function formatDateTimeLabel(date: Date, timeZone: string): string {
  const p = parts(date, timeZone);
  return `${DAYS[p.weekday]} ${p.day} ${MONTHS[p.month - 1]} ${p.year} · ${formatClock(date, timeZone)}`;
}

/** "Jum 11 Des 2026" (header Ringkasan bisnis di HP). */
export function formatDateLabel(date: Date, timeZone: string): string {
  const p = parts(date, timeZone);
  return `${DAYS[p.weekday]} ${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
}

/** Tanggal bisnis (YYYY-MM-DD) di zona waktu outlet. */
export function businessDate(date: Date, timeZone: string): string {
  const p = parts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}
