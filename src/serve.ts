import type { FastifyInstance } from "fastify";
import type { Config } from "./config.ts";

/** Abre a porta e fecha direito quando a hospedagem pede. */
export async function serve(
  app: FastifyInstance,
  { host, port }: Pick<Config, "host" | "port">,
): Promise<void> {
  // A hospedagem manda SIGTERM ao trocar de versão. O close espera as requisições em andamento.
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, async () => {
      try {
        await app.close();
      } catch (error) {
        app.log.error(error);
        process.exitCode = 1;
      }
    });
  }
  await app.listen({ host, port });
}
