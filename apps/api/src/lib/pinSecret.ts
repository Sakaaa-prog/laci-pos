import { hash } from "@node-rs/argon2";

/** Argon2id (OWASP: m=19 MiB, t=2, p=1). Algoritma 2 = Argon2id. */
export const ARGON_OPTIONS = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;
export const hashPinSecret = (pin: string) => hash(pin, ARGON_OPTIONS);
