import { bankApi } from "./adapters/bank-api/client.ts";
import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";

const config = loadConfig(process.env);
const app = buildApp({ ...config, data: bankApi(config.bankApi) });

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

await app.listen({ host: config.host, port: config.port });
