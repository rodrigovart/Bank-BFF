import Fastify, { type FastifyInstance } from "fastify";
import type { Config } from "../config.ts";
import { hideInternalErrors } from "../routes/errors.ts";

export interface PublicAccess {
  /** Fecha o BFF para a internet. Devolve `false` se já estava fechado. */
  close(): Promise<boolean>;
}

type Notice = { costAmount: number; budgetAmount: number };

/**
 * Recebe os avisos de orçamento do Google, que chegam várias vezes por dia com o gasto do mês até ali.
 * Responder erro faz o aviso ser entregue de novo.
 */
export function buildGuard(logLevel: Config["logLevel"], access: PublicAccess): FastifyInstance {
  const app = Fastify({ logger: { level: logLevel } });
  hideInternalErrors(app);

  app.post<{ Body: { message: { data: string } } }>(
    "/",
    {
      schema: {
        body: {
          type: "object",
          required: ["message"],
          properties: {
            message: { type: "object", required: ["data"], properties: { data: { type: "string" } } },
          },
        },
      },
    },
    async ({ body, log }, reply) => {
      const notice = readNotice(body.message.data);
      if (!notice) {
        // Sem entender o aviso, não há guarda. Precisa aparecer no log como erro.
        log.error("Aviso de orçamento fora do formato.");
        return reply.code(400).send({ error: "Aviso fora do formato." });
      }
      if (notice.costAmount >= notice.budgetAmount) {
        const didClose = await access.close();
        log.warn(notice, didClose ? "Orçamento atingido: acesso público fechado." : "Continua fechado.");
      }
      return reply.code(204).send();
    },
  );

  return app;
}

function readNotice(data: string): Notice | null {
  let notice: unknown;
  try {
    notice = JSON.parse(Buffer.from(data, "base64").toString());
  } catch {
    return null;
  }
  if (typeof notice !== "object" || notice === null) return null;
  const { costAmount, budgetAmount } = notice as Record<string, unknown>;
  if (typeof costAmount !== "number" || typeof budgetAmount !== "number" || budgetAmount <= 0) return null;
  return { costAmount, budgetAmount };
}
