/** Partida do guarda de gasto: mesma imagem do BFF, em um serviço à parte e fechado para a internet. */
import { googlePublicAccess } from "./adapters/google/public-access.ts";
import { loadGuardConfig } from "./config.ts";
import { serve } from "./serve.ts";
import { buildGuard } from "./spending/guard.ts";

const config = loadGuardConfig(process.env);
await serve(buildGuard(config.logLevel, googlePublicAccess(config.service)), config);
