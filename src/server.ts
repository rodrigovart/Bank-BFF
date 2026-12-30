import { bankApi } from "./adapters/bank-api/client.ts";
import { migrate, openDatabase } from "./adapters/database/database.ts";
import { databaseDevices } from "./adapters/database/devices.ts";
import { googleIdentity } from "./adapters/google/metadata.ts";
import { buildApp } from "./app.ts";
import { loadConfig, loadDatabaseUrl } from "./config.ts";
import { serve } from "./serve.ts";

const config = loadConfig(process.env);
const { url, hasGoogleIdentity } = config.bankApi;
const identity = hasGoogleIdentity ? googleIdentity(new URL(url).origin) : undefined;
const pool = openDatabase(loadDatabaseUrl(process.env));
const api = bankApi(config.bankApi, fetch, identity);
const app = buildApp({
  ...config,
  data: api,
  changes: api,
  devices: databaseDevices(pool),
});
// Depois das requisições em andamento, que ainda usam o banco.
app.addHook("onClose", () => pool.end());

await migrate(pool);
await serve(app, config);
