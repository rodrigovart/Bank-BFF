/** Gera o código que o app pede na primeira vez: `npm run pair`. */
import { migrate, openDatabase } from "../adapters/database/database.ts";
import { databaseDevices } from "../adapters/database/devices.ts";
import { loadDatabaseUrl } from "../config.ts";
import { PAIRING_MINUTES, showCode } from "../devices/devices.ts";

const pool = openDatabase(loadDatabaseUrl(process.env));
try {
  await migrate(pool);
  const code = await databaseDevices(pool).openPairing();
  console.log(`Código: ${showCode(code)}\nVale uma vez, por ${PAIRING_MINUTES} minutos.`);
} finally {
  await pool.end();
}
