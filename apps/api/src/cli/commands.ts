import type { SqlRunner } from "../db/sql";
import { createOutlet, createRegister, createUser, linkDevice, revokeDevice, seedKedaiPelita, unlockPin } from "../provisioning";
import { deleteTenantData, exportTenantData } from "../provisioning/dataExport";
import type { ObjectStorage } from "../storage/objectStorage";
import { createCustomer, listTenants, resetOwnerPin, setTenantStatus } from "../provisioning/admin";

export const HELP = `Alat penyedia Laci (hanya dijalankan penjual di mesin dengan akses basis data; bukan layar pelanggan). Butuh DATABASE_URL.

  Pelanggan
  tenant:create  --name N --owner-name NAMA [--owner-pin 4digit] [--outlet-name N] [--timezone Asia/Makassar] [--ttl 1440]
                 Buat pelanggan baru: gerai, laci, pemilik, kode pemulihan, dan tautan aktivasi HP pemilik (sekali pakai).
                 PIN awal (acak bila tanpa --owner-pin) dan kode pemulihan hanya ditampilkan SEKALI di sini.
  tenant:list                                 Daftar pelanggan (status, jumlah perangkat aktif dan pengguna)
  tenant:suspend --tenant T                   Nonaktifkan pelanggan (perangkatnya langsung ditolak; data utuh)
  tenant:activate --tenant T                  Aktifkan kembali
  tenant:export  --tenant T [--out FOLDER]    Ekspor SELURUH data satu pelanggan ke folder (CSV per tabel, transaksi.json, manifest.json).
                 PIN, hash PIN, kode pemulihan, dan token tidak diekspor. Folder harus belum ada atau kosong. Dicatat di audit penyedia.
  tenant:delete-data --tenant T --konfirmasi-nama-tenant "NAMA PERSIS" --ya-hapus-permanen
                 Hapus PERMANEN seluruh data pelanggan (transaksi, shift, menu, pengguna, audit, foto). Tidak dapat dibatalkan.
                 Ekspor dulu dan serahkan ke pelanggan. Dicatat di audit penyedia (tabel provider_audit) yang tetap ada.
  owner:reset-pin --tenant T [--user U] [--pin 4digit] --konfirmasi-verifikasi
                 Atur ulang PIN pemilik bila kode pemulihan hilang. Verifikasi identitas pemilik DULU.

  Perangkat dan data dasar
  device:link    --tenant T --outlet O --kind register|owner [--register R] --name N [--ttl 30]
  device:revoke  --device D
  pin:unlock     --user U                     Buka kunci PIN pengguna
  outlet:create  --tenant T --name N --code C [--timezone Asia/Makassar]
  register:create --tenant T --outlet O --name N --code C
  user:create    --tenant T --outlet O --name N --role owner|manager|cashier --pin 1234
  seed                                        Data contoh "Kedai Pelita" (hanya pengembangan)
Tautan aktivasi: \${APP_URL}/aktivasi?t=<token> (sekali pakai, kedaluwarsa).`;

function flags(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) {
      // Bendera tanpa nilai (mis. --konfirmasi-verifikasi) bernilai "true".
      const next = argv[i + 1];
      out[a.slice(2)] = next === undefined || next.startsWith("--") ? "true" : argv[++i]!;
    }
  }
  return out;
}
const need = (f: Record<string, string>, k: string) => {
  if (!f[k]) throw new Error(`Opsi --${k} wajib.`);
  return f[k]!;
};


/** Jalankan satu perintah dan kembalikan keluarannya (teks). Dipisah dari `admin.ts` agar dapat diuji tanpa PostgreSQL sungguhan. */
export async function runCommand(db: SqlRunner, cmd: string, rest: string[], appUrl: string, storage?: ObjectStorage): Promise<string> {
  const f = flags(rest);
  const lines: string[] = [];
  const out = (x: unknown) => void lines.push(String(x));
  switch (cmd) {
      case "seed": {
        if (process.env.NODE_ENV === "production") throw new Error("seed menolak berjalan di produksi (PIN contoh).");
        out(JSON.stringify(await seedKedaiPelita(db), null, 2));
        break;
      }
      case "tenant:create": {
        const c = await createCustomer(db, { name: need(f, "name"), ownerName: need(f, "owner-name"), ownerPin: f["owner-pin"], outletName: f["outlet-name"], timezone: f.timezone, ttlMinutes: f.ttl ? Number(f.ttl) : undefined });
        out(
          [
            `Pelanggan dibuat: ${c.tenantId}`,
            `Gerai: ${c.outletId}  Laci: ${c.registerId}  Pemilik: ${c.ownerId}`,
            "",
            "RAHASIA (hanya ditampilkan sekali; serahkan langsung kepada pemilik, jangan disimpan di chat atau berkas):",
            `  PIN awal pemilik : ${c.ownerPin}`,
            `  Kode pemulihan   : ${c.recoveryCode}`,
            "",
            `Tautan aktivasi HP pemilik (sekali pakai, sampai ${c.activation.expiresAt.toISOString()}):`,
            `  ${appUrl}/aktivasi?t=${c.activation.token}`,
            "",
            `Tablet kasir: pnpm admin device:link --tenant ${c.tenantId} --outlet ${c.outletId} --kind register --register ${c.registerId} --name "Tablet kasir"`,
          ].join("\n"),
        );
        break;
      }
      case "tenant:list": {
        const rows = await listTenants(db);
        out(rows.length ? rows.map((t) => `${t.id}  ${t.status.padEnd(9)} ${t.name}  (perangkat aktif ${t.activeDevices}, pengguna ${t.users}, dibuat ${t.createdAt.slice(0, 10)})`).join("\n") : "Belum ada pelanggan.");
        break;
      }
      case "tenant:export": {
        const tenant = need(f, "tenant");
        const dir = f.out ?? `./ekspor/${tenant}-${new Date().toISOString().slice(0, 10)}`;
        const r = await exportTenantData(db, tenant, dir);
        out([`Ekspor selesai: ${r.dir}`, ...Object.entries(r.counts).map(([k, n]) => `  ${k}: ${n} baris`), "Berkas berisi data usaha pelanggan: simpan dengan aman dan serahkan hanya kepada pemilik."].join("\n"));
        break;
      }
      case "tenant:delete-data": {
        const tenant = need(f, "tenant");
        if (f["ya-hapus-permanen"] !== "true") throw new Error("Penghapusan permanen menolak jalan tanpa --ya-hapus-permanen (dan --konfirmasi-nama-tenant \"NAMA PERSIS\"). Ekspor data dulu dengan tenant:export.");
        const r = await deleteTenantData(db, tenant, { confirmName: need(f, "konfirmasi-nama-tenant"), storage });
        out(["Data pelanggan dihapus permanen.", ...Object.entries(r.deleted).map(([k, n]) => `  ${k}: ${n} baris`), `Objek penyimpanan dihapus: ${r.objectsDeleted}${r.objectErrors ? ` (gagal: ${r.objectErrors}, hapus manual)` : ""}`, "Tercatat di audit penyedia."].join("\n"));
        break;
      }
      case "tenant:suspend":
        await setTenantStatus(db, need(f, "tenant"), "suspended");
        out("Pelanggan dinonaktifkan; perangkatnya ditolak sampai diaktifkan kembali.");
        break;
      case "tenant:activate":
        await setTenantStatus(db, need(f, "tenant"), "active");
        out("Pelanggan diaktifkan.");
        break;
      case "owner:reset-pin": {
        const r = await resetOwnerPin(db, { tenantId: need(f, "tenant"), userId: f.user, pin: f.pin, confirmedIdentity: f["konfirmasi-verifikasi"] === "true" });
        out(`PIN pemilik ${r.ownerName} diatur ulang. PIN baru (hanya ditampilkan sekali; serahkan langsung): ${r.pin}\nKode pemulihan lama dihapus; minta pemilik membuat yang baru di Pengaturan setelah masuk.`);
        break;
      }
      case "outlet:create":
        out(await createOutlet(db, { tenantId: need(f, "tenant"), name: need(f, "name"), code: need(f, "code"), timezone: f.timezone }));
        break;
      case "register:create":
        out(await createRegister(db, { tenantId: need(f, "tenant"), outletId: need(f, "outlet"), name: need(f, "name"), code: need(f, "code") }));
        break;
      case "user:create":
        out(await createUser(db, { tenantId: need(f, "tenant"), outletIds: [need(f, "outlet")], name: need(f, "name"), role: need(f, "role") as "owner", pin: need(f, "pin") }));
        break;
      case "device:link": {
        const r = await linkDevice(db, { tenantId: need(f, "tenant"), outletId: need(f, "outlet"), kind: need(f, "kind") as "register", registerId: f.register, name: need(f, "name"), ttlMinutes: f.ttl ? Number(f.ttl) : undefined });
        out(`Perangkat ${r.deviceId}\nTautan (berlaku sampai ${r.expiresAt.toISOString()}):\n${appUrl}/aktivasi?t=${r.token}`);
        break;
      }
      case "pin:unlock":
        await unlockPin(db, need(f, "user"));
        out("Kunci PIN dibuka.");
        break;
      case "device:revoke":
        await revokeDevice(db, need(f, "device"));
        out("Perangkat dicabut.");
        break;
      default:
        throw new Error(`Perintah tidak dikenal: ${cmd}`);
    }

  return lines.join("\n");
}
