/** Mostra os aparelhos pareados, `npm run devices`, ou cancela um, `npm run devices -- remove <id>`. */
import { migrate, openDatabase } from "../adapters/database/database.ts";
import { databaseDevices } from "../adapters/database/devices.ts";
import { loadDatabaseUrl } from "../config.ts";

const [action = "list", id = "", ...rest] = process.argv.slice(2);
const isRemoval = action === "remove" && id !== "";
if (rest.length > 0 || (!isRemoval && (action !== "list" || id !== ""))) {
  console.error("Uso: npm run devices, ou npm run devices -- remove <id>");
  process.exit(2);
}

const pool = openDatabase(loadDatabaseUrl(process.env));
try {
  await migrate(pool);
  const devices = databaseDevices(pool);
  if (isRemoval) {
    const removed = await devices.remove(id);
    console.log(removed ? "Aparelho cancelado." : "Nenhum aparelho com esse id.");
    if (!removed) process.exitCode = 1;
  } else {
    const list = await devices.list();
    if (list.length === 0) console.log("Nenhum aparelho pareado.");
    for (const { id, name, pairedAt, lastUsedAt } of list)
      console.log(`${id}  ${name}  pareado em ${pairedAt}  último uso em ${lastUsedAt}`);
  }
} finally {
  await pool.end();
}
