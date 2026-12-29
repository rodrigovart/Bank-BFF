const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

export type Config = {
  host: string;
  port: number;
  logLevel: (typeof LOG_LEVELS)[number];
};

/** Lê o ambiente uma vez, na partida: configuração errada derruba o servidor antes da primeira requisição. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  // Só a própria máquina, por padrão. Abrir para a rede é uma escolha de quem publica.
  const host = env.HOST || "127.0.0.1";

  const rawPort = env.PORT || "3000";
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || port > 65535) {
    throw new Error("PORT precisa ser um número de 0 a 65535.");
  }

  const rawLevel = env.LOG_LEVEL || "info";
  const logLevel = LOG_LEVELS.find((level) => level === rawLevel);
  if (!logLevel) {
    throw new Error(`LOG_LEVEL precisa ser um destes: ${LOG_LEVELS.join(", ")}.`);
  }

  return { host, port, logLevel };
}
