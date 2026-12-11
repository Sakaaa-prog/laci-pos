import { createPgRunner } from "./pg";
import { migrate } from "./migrate";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL belum diatur.");
  process.exit(1);
}
const db = createPgRunner(url);
migrate(db)
  .then((a) => console.log(a.length ? `Migrasi diterapkan: ${a.join(", ")}` : "Tidak ada migrasi baru."))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.close());
