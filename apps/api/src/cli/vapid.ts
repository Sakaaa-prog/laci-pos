import { generateVapid } from "../modules/notify";

/** Cetak sepasang kunci VAPID baru untuk notifikasi push. Simpan sebagai variabel lingkungan server; kunci privat rahasia. */
const k = generateVapid();
console.log(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}\nVAPID_SUBJECT=mailto:GANTI-DENGAN-ALAMAT-OPERATOR`);
