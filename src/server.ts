import { bankApi } from "./adapters/bank-api/client.ts";
import { migrate, openDatabase } from "./adapters/database/database.ts";
import { databaseDevices } from "./adapters/database/devices.ts";
import { buildApp } from "./app.ts";
import { loadConfig, loadDatabaseUrl } from "./config.ts";

const config = loadConfig(process.env);
const pool = openDatabase(loadDatabaseUrl(process.env));
const app = buildApp({ ...config, data: bankApi(config.bankApi), devices: databaseDevices(pool) });
// Depois das requisições em andamento, que ainda usam o banco.
app.addHook("onClose", () => pool.end());

// A hospedagem manda SIGTERM ao trocar de versão. O close espera as requisições em andamento.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    try {
      await app.close();
    } catch (error) {
      app.log.error(error);
      process.exitCode = 1;
    }
  });
}

await migrate(pool);
await app.listen({ host: config.host, port: config.port });
