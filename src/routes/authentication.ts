import type { FastifyInstance } from "fastify";
import { type Devices, isToken } from "../devices/devices.ts";

/** Só passa quem apresenta a chave de um aparelho pareado. */
export function requireDevice(app: FastifyInstance, devices: Devices): void {
  app.addHook("onRequest", async (request, reply) => {
    const [, token = ""] = /^Bearer (.+)$/.exec(request.headers.authorization ?? "") ?? [];
    let isPaired: boolean;
    try {
      // Texto que nem parece uma chave não chega ao banco de dados.
      isPaired = isToken(token) && (await devices.authenticate(token));
    } catch (error) {
      // Não é 401: o app apagaria uma chave que ainda vale.
      request.log.error(error);
      return reply.code(503).send({ error: "Não foi possível conferir o acesso agora." });
    }
    if (!isPaired) return reply.code(401).send({ error: "Acesso não autorizado." });
  });
}
