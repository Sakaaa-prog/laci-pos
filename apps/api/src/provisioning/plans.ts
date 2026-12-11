export type Plan = "free" | "usaha" | "tumbuh";

/** Batas paket. Perangkat yang dihitung hanya perangkat laci (kind = 'register'), per outlet; HP pemilik tidak dihitung. */
export const PLAN_LIMITS: Record<Plan, { products: number; registerDevicesPerOutlet: number }> = {
  free: { products: 50, registerDevicesPerOutlet: 1 },
  usaha: { products: Infinity, registerDevicesPerOutlet: 3 },
  tumbuh: { products: Infinity, registerDevicesPerOutlet: Infinity },
};
