import type { FastifyInstance } from "fastify";
import { LOCAL_HOSTS } from "../config.ts";

/**
 * Página do Swagger em `/docs`, gerada dos schemas das rotas. Precisa entrar antes delas.
 * Os pacotes são de desenvolvimento e só são carregados aqui: em produção nem são instalados.
 */
export function docsRoutes(app: FastifyInstance): void {
  app.register(import("@fastify/swagger"), {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "Bank-BFF",
        version: "1",
        description:
          "As telas do app, prontas. Dinheiro em centavos, dias em `AAAA-MM-DD`, no fuso de Brasília.",
      },
      components: {
        securitySchemes: {
          key: {
            type: "http",
            scheme: "bearer",
            description: "A chave que `POST /v1/devices` devolve ao parear.",
          },
        },
      },
    },
  });
  app.register(import("@fastify/swagger-ui"), {
    routePrefix: "/docs",
    staticCSP: true,
    uiHooks: {
      // Um site aberto no mesmo computador, ou um proxy, chega aqui com outro nome de servidor.
      onRequest: (request, reply, done) => {
        if (LOCAL_HOSTS.includes(request.hostname)) return done();
        reply.code(404).send({ error: "Não encontrado." });
      },
    },
  });
}
