/**
 * Selisih jam server terhadap jam perangkat (ms), dari `serverNow` pada snapshot terakhir. Dipakai agar waktu buka kunci PIN dari
 * server dibandingkan dengan waktu kunci lokal pada jam yang sama. Nol bila belum pernah ada snapshot sejak aplikasi dibuka.
 */
let offset = 0;
export const setClockOffset = (ms: number) => {
  offset = Number.isFinite(ms) ? ms : 0;
};
export const getClockOffset = () => offset;
