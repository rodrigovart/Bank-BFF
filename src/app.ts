import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import type { Config } from "./config.ts";
import type { Devices } from "./devices/devices.ts";
import { requireDevice } from "./routes/authentication.ts";
import { deviceRoutes } from "./routes/devices.ts";
import { docsRoutes } from "./routes/docs.ts";
import { healthRoutes } from "./routes/health.ts";
import { screenRoutes } from "./routes/screens.ts";
import type { BankData } from "./screens/bank-data.ts";

type Dependencies = Pick<Config, "logLevel" | "docs"> & {
  data: BankData;
  devices: Devices;
  now?: () => Date;
};

/** Monta o servidor sem abrir porta, para os testes usarem o mesmo que vai para produção. */
export function buildApp({
  logLevel,
  docs,
  data,
  devices,
  now = () => new Date(),
}: Dependencies): FastifyInstance {
  const app = Fastify({ logger: { level: logLevel } });

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return reply.code(status).send({ error: error.message });
    }
    // O detalhe fica no log: a mensagem interna pode revelar dado ou estrutura do servidor.
    request.log.error(error);
    return reply.code(500).send({ error: "Erro interno." });
  });

  if (docs) docsRoutes(app);
  app.register(healthRoutes);
  app.register(async (openApp) => deviceRoutes(openApp, devices));
  // Tudo que entrar neste bloco exige um aparelho pareado. Rota nova de tela nasce aqui dentro.
  app.register(async (protectedApp) => {
    requireDevice(protectedApp, devices);
    screenRoutes(protectedApp, data, now);
  });

  return app;
}
