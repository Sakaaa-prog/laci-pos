import { createPgRunner } from "../db/pg";
import { migrate } from "../db/migrate";
import { createStorage } from "../storage/factory";
import { HELP, runCommand } from "./commands";

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const url = process.env.DATABASE_URL;
  if (!cmd || cmd === "help" || !url) {
    console.log(HELP);
    if (cmd && cmd !== "help") throw new Error("DATABASE_URL belum diatur.");
    return;
  }
  const db = createPgRunner(url);
  try {
    await migrate(db);
    console.log(await runCommand(db, cmd, rest, process.env.APP_URL ?? "http://localhost:5173", cmd === "tenant:delete-data" ? createStorage(process.env) : undefined));
  } finally {
    await db.close();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
