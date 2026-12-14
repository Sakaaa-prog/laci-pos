/**
 * TIDAK DIPAKAI untuk QRIS sejak QRIS statis (gambar QRIS pemilik di Pengaturan, dikonfirmasi manual oleh kasir).
 * Antarmuka dan penyedia tiruan dipertahankan hanya agar penyedia nyata dapat dipasang nanti; tidak ada rute atau klien yang memanggilnya.
 *
 * Antarmuka penyedia pembayaran. Mengganti penyedia QRIS hanya berarti mengganti implementasi ini;
 * lapisan HTTP dan klien tidak berubah. Konfirmasi tetap manual oleh kasir ("Dana QRIS telah diterima").
 */
export interface QrisCharge {
  providerRef: string;
  /** Muatan yang dirender menjadi kode QR oleh klien. */
  payload: string;
  expiresAt: number;
}

export interface PaymentProvider {
  readonly name: string;
  createQris(input: { tenantId: string; amount: number; now?: number }): Promise<QrisCharge>;
}

export const QRIS_TTL_MS = 5 * 60_000;

/** Penyedia tiruan untuk pengembangan dan uji: tidak menghubungi pihak luar. */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock";
  async createQris({ amount, now = Date.now() }: { tenantId: string; amount: number; now?: number }): Promise<QrisCharge> {
    const providerRef = `mock-${crypto.randomUUID()}`;
    return { providerRef, payload: `MOCK-QRIS|${providerRef}|${amount}`, expiresAt: now + QRIS_TTL_MS };
  }
}
