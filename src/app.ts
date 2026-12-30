import Fastify, { type FastifyInstance } from "fastify";
import type { Config } from "./config.ts";
import type { Devices } from "./devices/devices.ts";
import { requireDevice } from "./routes/authentication.ts";
import { changeRoutes } from "./routes/changes.ts";
import { deviceRoutes, pairingCodeRoute } from "./routes/devices.ts";
import { docsRoutes } from "./routes/docs.ts";
import { hideInternalErrors } from "./routes/errors.ts";
import { healthRoutes } from "./routes/health.ts";
import { logBodies } from "./routes/log-bodies.ts";
import { limitCalls } from "./routes/rate-limit.ts";
import { screenRoutes } from "./routes/screens.ts";
import type { BankChanges, BankData } from "./screens/bank-data.ts";

type Dependencies = Pick<Config, "logLevel" | "logBodies" | "docs" | "proxyHops"> & {
  data: BankData;
  changes: BankChanges;
  devices: Devices;
  now?: () => Date;
  /** Para onde o log vai. Sem ele, para a saída do processo. */
  logStream?: { write(line: string): void };
};

/** Monta o servidor sem abrir porta, para os testes usarem o mesmo que vai para produção. */
export function buildApp({
  logLevel,
  logBodies: hasBodies,
  docs,
  proxyHops,
  data,
  changes,
  devices,
  now = () => new Date(),
  logStream,
}: Dependencies): FastifyInstance {
  const app = Fastify({
    logger: { level: logLevel, ...(logStream && { stream: logStream }) },
    // Cada proxy acrescenta no fim da lista quem o chamou: o que vem antes disso pode ter sido inventado.
    trustProxy: (_address, hop) => hop < proxyHops,
  });

  hideInternalErrors(app);
  // Antes de tudo que usa o banco de dados, inclusive a conferência da chave.
  limitCalls(app, now);

  if (docs) docsRoutes(app);
  app.register(healthRoutes);
  app.register(async (openApp) => {
    deviceRoutes(openApp, devices);
    screenRoutes(openApp, data, now);
  });
  // Tudo que entrar neste bloco exige um aparelho pareado. Rota nova de tela nasce aqui dentro.
  app.register(async (protectedApp) => {
    // O iPhone guardaria a resposta em disco sozinho, e o app não deixa dado financeiro no aparelho.
    protectedApp.addHook("onRequest", async (_request, reply) => {
      reply.header("cache-control", "no-store");
    });
    requireDevice(protectedApp, devices);
    protectedApp.register(async (bankApp) => {
      if (hasBodies) logBodies(bankApp);
      changeRoutes(bankApp, changes);
    });
    // Fora do bloco acima: a resposta leva um código, que não pode ir para o log.
    pairingCodeRoute(protectedApp, devices);
  });

  return app;
}
