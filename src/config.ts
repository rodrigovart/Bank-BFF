const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

/** Os nomes pelos quais só a própria máquina se alcança. */
export const LOCAL_HOSTS = ["127.0.0.1", "localhost", "::1"];

export type Config = {
  host: string;
  port: number;
  logLevel: (typeof LOG_LEVELS)[number];
  /** Chave que o app apresenta em toda chamada. */
  appKey: string;
  bankApi: { url: string; key: string };
  /** Liga a página `/docs`, que abre sem chave. */
  docs: boolean;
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

  const url = env.BANK_API_URL ?? "";
  const { protocol, hostname = "", pathname, search } = URL.parse(url) ?? {};
  // Sem HTTPS, a chave e os dados passariam abertos pela rede. Na própria máquina não há rede.
  if (protocol !== "https:" && !(protocol === "http:" && ["127.0.0.1", "localhost"].includes(hostname))) {
    throw new Error("BANK_API_URL precisa ser um endereço https, ou http só na própria máquina.");
  }

  // As rotas partem da raiz: um caminho aqui seria ignorado, e o erro só apareceria como tela vazia.
  if (pathname !== "/" || search)
    throw new Error("BANK_API_URL não pode ter caminho, só o endereço do servidor.");

  const appKey = secret(env, "APP_KEY");
  const key = secret(env, "BANK_API_KEY");
  // Quem extraísse a chave do app entraria direto na API, que tem tudo.
  if (appKey === key) throw new Error("APP_KEY e BANK_API_KEY precisam ser diferentes.");

  const docs = env.DOCS === "true";
  // Aberta para a rede, a página daria o mapa da API a qualquer um.
  if (docs && !LOCAL_HOSTS.includes(host)) {
    throw new Error("DOCS só pode ser ligado quando HOST é a própria máquina.");
  }

  return { host, port, logLevel, appKey, bankApi: { url, key }, docs };
}

function secret(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name] ?? "";
  if (value.length < 32) throw new Error(`${name} precisa ter pelo menos 32 caracteres.`);
  return value;
}
