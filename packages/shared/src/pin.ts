/**
 * Hash PIN yang sama di server (Node) dan klien (WebCrypto): PBKDF2-SHA256 dengan garam per pengguna.
 * Klien memakainya untuk login offline. Ruang PIN 4 digit kecil; pertahanan utamanya adalah penguncian,
 * token perangkat, dan KDF yang lambat, bukan kerahasiaan hash.
 */
export const PIN_ITERATIONS = 120_000;

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function randomSalt(): string {
  return toB64(crypto.getRandomValues(new Uint8Array(16)));
}

export async function hashPin(pin: string, saltB64: string): Promise<string> {
  const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PIN_ITERATIONS }, key, 256);
  return toB64(new Uint8Array(bits));
}

export async function verifyPin(pin: string, saltB64: string, expected: string): Promise<boolean> {
  const got = await hashPin(pin, saltB64);
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
