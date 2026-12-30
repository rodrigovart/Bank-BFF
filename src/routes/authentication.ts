import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { type Devices, isToken } from "../devices/devices.ts";

export const refuse = (reply: FastifyReply) => reply.code(401).send({ error: "Acesso não autorizado." });

/** A chave que veio na chamada, ou vazio. */
export const tokenOf = (request: FastifyRequest) =>
  /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1] ?? "";

/** Só passa quem apresenta a chave de um aparelho pareado. */
export function requireDevice(app: FastifyInstance, devices: Devices): void {
  app.addHook("onRequest", async (request, reply) => {
    const token = tokenOf(request);
    let isPaired: boolean;
    try {
      // Texto que nem parece uma chave não chega ao banco de dados.
      isPaired = isToken(token) && (await devices.authenticate(token));
    } catch (error) {
      // Não é 401: o app apagaria uma chave que ainda vale.
      request.log.error(error);
      return reply.code(503).send({ error: "Não foi possível conferir o acesso agora." });
    }
    if (!isPaired) return refuse(reply);
  });
}
