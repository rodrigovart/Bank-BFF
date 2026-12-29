import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { BankData } from "../screens/bank-data.ts";
import { buildHome } from "../screens/home.ts";
import { buildStatement } from "../screens/statement.ts";
import { failures, homeResponse, protectedRoute, statementResponse } from "./schemas.ts";

const statementQuery = {
  type: "object",
  required: ["month"],
  properties: {
    month: { type: "string", description: "Em `AAAA-MM`.", pattern: "^20\\d{2}-(0[1-9]|1[0-2])$" },
  },
} as const;

export function screenRoutes(app: FastifyInstance, data: BankData, now: () => Date): void {
  app.get<{ Querystring: { month?: string } }>(
    "/v1/home",
    {
      schema: {
        ...protectedRoute,
        summary: "Início: o mês atual e os bancos",
        response: { 200: homeResponse, 401: failures[401], 503: failures[503] },
      },
    },
    async (request, reply) => {
      const { screen, failures } = await buildHome(data, now(), request.query.month);
      warn(request, failures);
      return screen.summary === null && screen.banks === null ? unavailable(reply) : screen;
    },
  );

  app.get<{ Querystring: { month: string } }>(
    "/v1/statement",
    {
      schema: {
        ...protectedRoute,
        summary: "Extrato de um mês, por dia",
        querystring: statementQuery,
        response: { 200: statementResponse, ...failures },
      },
    },
    async (request, reply) => {
      const { screen, failures } = await buildStatement(data, request.query.month);
      warn(request, failures);
      return screen ?? unavailable(reply);
    },
  );
}

function warn(request: FastifyRequest, failures: string[]): void {
  if (failures.length > 0) request.log.warn({ failures }, "Tela incompleta");
}

const unavailable = (reply: FastifyReply) =>
  reply.code(503).send({ error: "Não foi possível carregar seus dados agora." });
