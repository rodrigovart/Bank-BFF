import type { FastifyError, FastifyInstance } from "fastify";

export function hideInternalErrors(app: FastifyInstance): void {
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return reply.code(status).send({ error: error.message });
    }
    // O detalhe fica no log: a mensagem interna pode revelar dado ou estrutura do servidor.
    request.log.error(error);
    return reply.code(500).send({ error: "Erro interno." });
  });
}
