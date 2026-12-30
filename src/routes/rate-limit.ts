import { isIPv6 } from "node:net";
import type { FastifyInstance } from "fastify";

const WINDOW_MS = 60_000;
/** O app faz poucas chamadas por tela. Aqui só chega quem está tentando em série. */
export const MAX_CALLS = 300;
/** Teto da memória gasta com quem troca de endereço a cada chamada. */
export const MAX_ORIGINS = 10_000;

/** Recusa a origem que passou do limite no minuto, antes de ela gastar uma conexão do banco de dados. */
export function limitCalls(app: FastifyInstance, now: () => Date): void {
  const calls = new Map<string, number>();
  let windowEnd = 0;

  app.addHook("onRequest", async (request, reply) => {
    // A hospedagem pergunta sempre, e a resposta não usa o banco.
    if (request.routeOptions.url === "/health") return;
    const time = now().getTime();
    if (time >= windowEnd) {
      calls.clear();
      windowEnd = time + WINDOW_MS;
    }
    const origin = networkOf(request.ip);
    const count = calls.get(origin) ?? 0;
    if (count >= MAX_CALLS) {
      reply.header("retry-after", Math.ceil((windowEnd - time) / 1000));
      return reply.code(429).send({ error: "Muitas chamadas seguidas. Tente de novo em um minuto." });
    }
    if (count === 0 && calls.size >= MAX_ORIGINS) {
      const [oldest = ""] = calls.keys();
      calls.delete(oldest);
    }
    calls.set(origin, count + 1);
  });
}

/** Em IPv6, cada casa recebe uma rede /64 inteira: contar por endereço deixaria trocar de origem à vontade. */
function networkOf(address: string): string {
  if (!isIPv6(address) || address.startsWith("::ffff:")) return address;
  const [head = "", tail] = address.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : 8 - start.length - end.length;
  const groups = [...start, ...Array<string>(zeros).fill("0"), ...end];
  return groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":");
}
