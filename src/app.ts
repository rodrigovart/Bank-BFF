import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import type { Config } from "./config.ts";
import { requireAppKey } from "./routes/authentication.ts";
import { docsRoutes } from "./routes/docs.ts";
import { healthRoutes } from "./routes/health.ts";
import { screenRoutes } from "./routes/screens.ts";
import type { BankData } from "./screens/bank-data.ts";

type Dependencies = Pick<Config, "logLevel" | "appKey" | "docs"> & { data: BankData; now?: () => Date };

/** Monta o servidor sem abrir porta, para os testes usarem o mesmo que vai para produção. */
export function buildApp({
  logLevel,
  appKey,
  docs,
  data,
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
  // Tudo que entrar neste bloco exige a chave. Rota nova de tela nasce aqui dentro.
  app.register(async (protectedApp) => {
    requireAppKey(protectedApp, appKey);
    screenRoutes(protectedApp, data, now);
  });

  return app;
}
