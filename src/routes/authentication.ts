import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";

const digest = (text: string) => createHash("sha256").update(text).digest();

/**
 * Chave única do app, provisória: vale enquanto o BFF só atende a própria máquina.
 * Antes de publicar, ela dá lugar ao login, com sessão que vence.
 */
export function requireAppKey(app: FastifyInstance, appKey: string): void {
  const expected = digest(`Bearer ${appKey}`);
  app.addHook("onRequest", async (request, reply) => {
    // Os resumos têm sempre o mesmo tamanho, e a comparação leva o mesmo tempo com qualquer chave errada.
    if (timingSafeEqual(digest(request.headers.authorization ?? ""), expected)) return;
    return reply.code(401).send({ error: "Acesso não autorizado." });
  });
}
