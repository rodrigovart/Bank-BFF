import type { FastifyInstance } from "fastify";

/** O Cloud Run corta cada linha de log aqui, e o resto se perde. */
export const MAX_LINE_BYTES = 102_400;
/** A folga é para o endereço e os campos que o log acrescenta. */
const MAX_BODY_BYTES = 80_000;
/** Cada caractere ocupa até 4 bytes. Com `u`, um emoji conta como um só e não é partido. */
const PART = /.{1,20000}/gsu;

const MESSAGE = "Corpo da chamada";
const HIDDEN = "[oculto]";
const SECRET_FIELDS = ["token", "code", "authorization", "apikey", "itemid", "cpf"];
/** Com ou sem pontuação: o banco põe o CPF de quem recebeu no nome de alguns lançamentos. */
const CPF = /(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g;

/**
 * Registra o que cada rota de `app` recebeu e respondeu, com saldo e lançamento.
 * O corpo que não cabe em uma linha sai em partes, na ordem.
 * Rota que recebe ou devolve chave de aparelho ou código de pareamento não pode nascer neste `app`.
 */
export function logBodies(app: FastifyInstance): void {
  app.addHook("onSend", async (request, reply, payload) => {
    const call = { method: request.method, url: request.url, status: reply.statusCode };
    const bodies = {
      requestBody: request.body === undefined ? undefined : readable(JSON.stringify(request.body)),
      responseBody: typeof payload === "string" && payload !== "" ? readable(payload) : undefined,
    };
    const text = JSON.stringify(bodies);
    if (Buffer.byteLength(text) <= MAX_BODY_BYTES) {
      request.log.info({ ...call, ...bodies }, MESSAGE);
      return;
    }
    // Sem teto de partes: o dono quer o corpo inteiro, e só um aparelho pareado chega até aqui.
    const texts = text.match(PART) ?? [];
    for (const [index, part] of texts.entries())
      request.log.info({ ...call, part: index + 1, parts: texts.length, text: part }, MESSAGE);
  });
}

/** Como objeto, o log deixa procurar por campo. O que não é JSON fica de fora: não há como esconder os campos dele. */
function readable(json: string): unknown {
  try {
    return JSON.parse(json, hideSecrets);
  } catch {
    return "[não é JSON]";
  }
}

function hideSecrets(field: string, value: unknown): unknown {
  if (SECRET_FIELDS.includes(field.toLowerCase())) return HIDDEN;
  return typeof value === "string" ? value.replace(CPF, HIDDEN) : value;
}
