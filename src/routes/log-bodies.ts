import type { FastifyInstance } from "fastify";

/** O Google recusa um registro acima de 256 KB. A folga é para o resto da linha. */
export const MAX_BODY_BYTES = 200_000;
/** Cortado, o corpo vira texto, e cada aspa dele ocupa dois bytes. */
const CUT_BYTES = 100_000;

const HIDDEN = "[oculto]";
const SECRET_FIELDS = ["token", "code", "authorization", "apikey", "itemid", "cpf"];
/** Com ou sem pontuação: o banco põe o CPF de quem recebeu no nome de alguns lançamentos. */
const CPF = /(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g;

/**
 * Registra o que cada rota de `app` recebeu e respondeu, com saldo e lançamento.
 * Rota que recebe ou devolve chave de aparelho ou código de pareamento não pode nascer neste `app`.
 */
export function logBodies(app: FastifyInstance): void {
  app.addHook("onSend", async (request, reply, payload) => {
    request.log.info(
      {
        method: request.method,
        url: request.url,
        status: reply.statusCode,
        requestBody: request.body === undefined ? undefined : readable(JSON.stringify(request.body)),
        responseBody: typeof payload === "string" && payload !== "" ? readable(payload) : undefined,
      },
      "Corpo da chamada",
    );
  });
}

/** Como objeto, o log deixa procurar por campo. O que não é JSON fica de fora: não há como esconder os campos dele. */
function readable(json: string): unknown {
  let body: unknown;
  try {
    body = JSON.parse(json, hideSecrets);
  } catch {
    return "[não é JSON]";
  }
  const text = JSON.stringify(body);
  const bytes = Buffer.byteLength(text);
  if (bytes <= MAX_BODY_BYTES) return body;
  return { cutFromBytes: bytes, start: Buffer.from(text).subarray(0, CUT_BYTES).toString() };
}

function hideSecrets(field: string, value: unknown): unknown {
  if (SECRET_FIELDS.includes(field.toLowerCase())) return HIDDEN;
  return typeof value === "string" ? value.replace(CPF, HIDDEN) : value;
}
