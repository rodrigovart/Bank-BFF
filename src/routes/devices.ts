import type { FastifyInstance } from "fastify";
import { type Devices, PAIRING_MINUTES, readCode, showCode } from "../devices/devices.ts";
import { refuse, tokenOf } from "./authentication.ts";
import { codeFailure, codeResponse, failures, pairedResponse, protectedRoute } from "./schemas.ts";

type Pairing = { code: string; name: string };

/** O pareamento é aberto porque é por ele que se entra. O código é a credencial. */
export function deviceRoutes(app: FastifyInstance, devices: Devices): void {
  app.post<{ Body: Pairing }>(
    "/v1/devices",
    {
      bodyLimit: 1024,
      schema: {
        summary: "Pareia um aparelho",
        description:
          "Troca um código pela chave do aparelho. Ela só aparece nesta resposta: o app a guarda no Keychain.",
        body: {
          type: "object",
          required: ["code", "name"],
          properties: {
            code: { type: "string", minLength: 1, maxLength: 20 },
            // O nome é mostrado no terminal de quem administra: precisa de algo visível, sem controle nem quebra de linha.
            // `DI` são os caracteres que não se desenham, e U+2800 é o braille vazio, que não está entre eles.
            name: {
              type: "string",
              pattern: "^(?=.*[^\\s\\p{DI}\\u2800])[^\\p{C}\\p{Zl}\\p{Zp}]{1,60}$",
              description: "Como o aparelho se chama.",
            },
          },
        },
        response: {
          201: pairedResponse,
          400: failures[400],
          401: codeFailure,
          429: failures[429],
          503: failures[503],
        },
      },
    },
    async ({ body, log }, reply) => {
      let token: string | null;
      try {
        token = await devices.pair(readCode(body.code), body.name);
      } catch (error) {
        log.error(error);
        return reply.code(503).send({ error: "Não foi possível parear agora. Tente de novo." });
      }
      if (token === null) return reply.code(401).send({ error: "Código errado ou vencido. Gere outro." });
      return reply.code(201).header("cache-control", "no-store").send({ token });
    },
  );
}

/** Quem já está dentro convida outro aparelho. Quem confere a pessoa é o iPhone, antes de chamar. */
export function pairingCodeRoute(app: FastifyInstance, devices: Devices): void {
  app.post(
    "/v1/devices/codes",
    {
      schema: {
        ...protectedRoute,
        summary: "Gera o código para parear outro aparelho",
        description: "Cancela o código anterior. Ele só aparece nesta resposta, e vale uma vez.",
        response: { 201: codeResponse, 401: failures[401], 429: failures[429], 503: failures[503] },
      },
    },
    async (request, reply) => {
      let code: string | null;
      try {
        code = await devices.openPairingFrom(tokenOf(request));
      } catch (error) {
        request.log.error(error);
        return reply.code(503).send({ error: "Não foi possível gerar o código agora. Tente de novo." });
      }
      if (code === null) return refuse(reply);
      return reply.code(201).send({ code: showCode(code), expiresInSeconds: PAIRING_MINUTES * 60 });
    },
  );
}
