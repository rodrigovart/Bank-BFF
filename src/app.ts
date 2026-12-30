import Fastify, { type FastifyInstance } from "fastify";
import type { Config } from "./config.ts";
import type { Devices } from "./devices/devices.ts";
import { requireDevice } from "./routes/authentication.ts";
import { changeRoutes } from "./routes/changes.ts";
import { deviceRoutes, pairingCodeRoute } from "./routes/devices.ts";
import { docsRoutes } from "./routes/docs.ts";
import { hideInternalErrors } from "./routes/errors.ts";
import { healthRoutes } from "./routes/health.ts";
import { limitCalls } from "./routes/rate-limit.ts";
import { screenRoutes } from "./routes/screens.ts";
import type { BankChanges, BankData } from "./screens/bank-data.ts";

type Dependencies = Pick<Config, "logLevel" | "docs" | "proxyHops"> & {
  data: BankData;
  changes: BankChanges;
  devices: Devices;
  now?: () => Date;
};

/** Monta o servidor sem abrir porta, para os testes usarem o mesmo que vai para produção. */
export function buildApp({
  logLevel,
  docs,
  proxyHops,
  data,
  changes,
  devices,
  now = () => new Date(),
}: Dependencies): FastifyInstance {
  const app = Fastify({
    logger: { level: logLevel },
    // Cada proxy acrescenta no fim da lista quem o chamou: o que vem antes disso pode ter sido inventado.
    trustProxy: (_address, hop) => hop < proxyHops,
  });

  hideInternalErrors(app);
  // Antes de tudo que usa o banco de dados, inclusive a conferência da chave.
  limitCalls(app, now);

  if (docs) docsRoutes(app);
  app.register(healthRoutes);
  app.register(async (openApp) => deviceRoutes(openApp, devices));
  // Tudo que entrar neste bloco exige um aparelho pareado. Rota nova de tela nasce aqui dentro.
  app.register(async (protectedApp) => {
    // O iPhone guardaria a resposta em disco sozinho, e o app não deixa dado financeiro no aparelho.
    protectedApp.addHook("onRequest", async (_request, reply) => {
      reply.header("cache-control", "no-store");
    });
    requireDevice(protectedApp, devices);
    screenRoutes(protectedApp, data, now);
    changeRoutes(protectedApp, changes);
    pairingCodeRoute(protectedApp, devices);
  });

  return app;
}
