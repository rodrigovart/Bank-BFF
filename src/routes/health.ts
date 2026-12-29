import type { FastifyInstance } from "fastify";

/** Diz à hospedagem que o processo está de pé. É a única rota sem autenticação: não devolve dado nenhum. */
export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", { schema: { summary: "Diz se o processo está de pé" } }, async () => ({ status: "ok" }));
}
