import { createPgRunner } from "../db/pg";
import { migrate } from "../db/migrate";
import { createOutlet, createRegister, createTenant, createUser, linkDevice, revokeDevice, seedKedaiPelita, unlockPin } from "../provisioning";

const HELP = `Provisioning Laci (alat internal, bukan layar). Butuh DATABASE_URL.

  seed                                         Data contoh "Kedai Pelita" (hanya pengembangan)
  tenant:create  --name N [--plan free|usaha|tumbuh]
  outlet:create  --tenant T --name N --code C [--timezone Asia/Makassar]
  register:create --tenant T --outlet O --name N --code C
  user:create    --tenant T --outlet O --name N --role owner|manager|cashier --pin 1234
  device:link    --tenant T --outlet O --kind register|owner [--register R] --name N [--ttl 30]
  device:revoke  --device D
  pin:unlock     --user U                      Pemilik membuka kunci PIN (berlaku di perangkat setelah sinkron)
Tautan aktivasi: \${APP_URL}/aktivasi?t=<token> (sekali pakai, kedaluwarsa singkat).`;

function flags(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) out[a.slice(2)] = argv[++i] ?? "";
  }
  return out;
}
const need = (f: Record<string, string>, k: string) => {
  if (!f[k]) throw new Error(`Opsi --${k} wajib.`);
  return f[k]!;
};

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const url = process.env.DATABASE_URL;
  if (!cmd || cmd === "help" || !url) {
    console.log(HELP);
    if (cmd && cmd !== "help") throw new Error("DATABASE_URL belum diatur.");
    return;
  }
  const f = flags(rest);
  const db = createPgRunner(url);
  try {
    await migrate(db);
    const appUrl = process.env.APP_URL ?? "http://localhost:5173";
    switch (cmd) {
      case "seed": {
        if (process.env.NODE_ENV === "production") throw new Error("seed menolak berjalan di produksi (PIN contoh).");
        console.log(JSON.stringify(await seedKedaiPelita(db), null, 2));
        break;
      }
      case "tenant:create":
        console.log(await createTenant(db, { name: need(f, "name"), plan: (f.plan as "free" | "usaha" | "tumbuh") ?? "free" }));
        break;
      case "outlet:create":
        console.log(await createOutlet(db, { tenantId: need(f, "tenant"), name: need(f, "name"), code: need(f, "code"), timezone: f.timezone }));
        break;
      case "register:create":
        console.log(await createRegister(db, { tenantId: need(f, "tenant"), outletId: need(f, "outlet"), name: need(f, "name"), code: need(f, "code") }));
        break;
      case "user:create":
        console.log(await createUser(db, { tenantId: need(f, "tenant"), outletIds: [need(f, "outlet")], name: need(f, "name"), role: need(f, "role") as "owner", pin: need(f, "pin") }));
        break;
      case "device:link": {
        const r = await linkDevice(db, { tenantId: need(f, "tenant"), outletId: need(f, "outlet"), kind: need(f, "kind") as "register", registerId: f.register, name: need(f, "name"), ttlMinutes: f.ttl ? Number(f.ttl) : undefined });
        console.log(`Perangkat ${r.deviceId}\nTautan (berlaku sampai ${r.expiresAt.toISOString()}):\n${appUrl}/aktivasi?t=${r.token}`);
        break;
      }
      case "pin:unlock":
        await unlockPin(db, need(f, "user"));
        console.log("Kunci PIN dibuka.");
        break;
      case "device:revoke":
        await revokeDevice(db, need(f, "device"));
        console.log("Perangkat dicabut.");
        break;
      default:
        console.log(HELP);
        throw new Error(`Perintah tidak dikenal: ${cmd}`);
    }
  } finally {
    await db.close();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
