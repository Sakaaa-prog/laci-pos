import { z } from "zod";

const n = z.number().int();
const period = z.object({
  omzet: n,
  trx: n,
  best: z.object({ name: z.string(), qty: n }).nullable(),
  /** Selisih laci pada shift yang ditutup dalam periode: jumlah shift berselisih, total kurang dan total lebih (rupiah, positif). */
  cash: z.object({ count: n, short: n, over: n }),
});
export const ownerReportSchema = z.object({
  outlets: z.array(z.object({ id: z.string(), name: z.string(), today: period, week: period })),
  /** Selisih kas kurang pada shift yang ditutup hari ini. */
  shortfalls: z.array(z.object({ outlet: z.string(), cashier: z.string(), amount: n })),
  /** Permintaan void yang menunggu keputusan dan diajukan hari ini, per gerai. */
  pendingVoids: z.array(z.object({ outlet: z.string(), count: n })),
});
export type OwnerReport = z.infer<typeof ownerReportSchema>;
export type OwnerPeriod = z.infer<typeof period>;
