export interface Schedule {
  label: string;
  startMinute: number;
  endMinute: number;
}

/** Jendela masuk dimulai 30 menit sebelum jam mulai dan berakhir pada jam selesai (aturan di desain). */
export const LOGIN_EARLY_MINUTES = 30;

export function inLoginWindow(minute: number, schedule: Schedule | null): boolean {
  if (!schedule) return true; // pemilik: akses penuh
  return minute >= schedule.startMinute - LOGIN_EARLY_MINUTES && minute <= schedule.endMinute;
}
