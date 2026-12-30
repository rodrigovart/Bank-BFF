const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

/** Os nomes pelos quais só a própria máquina se alcança. */
export const LOCAL_HOSTS = ["127.0.0.1", "localhost", "::1"];

type ServerConfig = { host: string; port: number; logLevel: (typeof LOG_LEVELS)[number] };

export type Config = ServerConfig & {
  /** Registra no log o que as rotas de dados recebem e respondem, com saldo e lançamento. */
  logBodies: boolean;
  /** Quantos proxies há na frente. Diz em que posição do cabeçalho está quem chamou de verdade. */
  proxyHops: number;
  bankApi: { url: string; key: string; hasGoogleIdentity: boolean };
  /** Liga a página `/docs`, que abre sem chave. */
  docs: boolean;
};

function loadServerConfig(env: NodeJS.ProcessEnv): ServerConfig {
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

/** Lê o ambiente uma vez, na partida: configuração errada derruba o servidor antes da primeira requisição. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const server = loadServerConfig(env);

  const url = env.BANK_API_URL ?? "";
  const { protocol, hostname = "", pathname, search } = URL.parse(url) ?? {};
  // Sem HTTPS, a chave e os dados passariam abertos pela rede. Na própria máquina não há rede.
  if (protocol !== "https:" && !(protocol === "http:" && ["127.0.0.1", "localhost"].includes(hostname))) {
    throw new Error("BANK_API_URL precisa ser um endereço https, ou http só na própria máquina.");
  }

  // As rotas partem da raiz: um caminho aqui seria ignorado, e o erro só apareceria como tela vazia.
  if (pathname !== "/" || search)
    throw new Error("BANK_API_URL não pode ter caminho, só o endereço do servidor.");

  const key = env.BANK_API_KEY ?? "";
  if (key.length < 32) throw new Error("BANK_API_KEY precisa ter pelo menos 32 caracteres.");

  const identity = env.BANK_API_IDENTITY ?? "";
  if (identity !== "" && !(identity === "google" && protocol === "https:"))
    throw new Error("BANK_API_IDENTITY só aceita `google`, com BANK_API_URL em https.");

  // Atrás de um proxy não declarado, todos pareceriam a mesma origem, e um gastaria o limite de todos.
  if (!env.PROXY_HOPS && !LOCAL_HOSTS.includes(server.host))
    throw new Error("PROXY_HOPS é obrigatório com HOST aberto para a rede. Sem proxy na frente, use 0.");
  const rawHops = env.PROXY_HOPS || "0";
  if (!/^[0-5]$/.test(rawHops)) throw new Error("PROXY_HOPS precisa ser um número de 0 a 5.");
  const proxyHops = Number(rawHops);

  const logBodies = env.LOG_BODIES === "true";
  const docs = env.DOCS === "true";
  // Aberta para a rede, a página daria o mapa da API a qualquer um.
  if (docs && (!LOCAL_HOSTS.includes(server.host) || proxyHops > 0)) {
    throw new Error("DOCS só pode ser ligado quando HOST é a própria máquina, sem proxy na frente.");
  }

  return {
    ...server,
    logBodies,
    proxyHops,
    bankApi: { url, key, hasGoogleIdentity: identity === "google" },
    docs,
  };
}

/** À parte porque os comandos de aparelhos só precisam do banco de dados. */
export function loadDatabaseUrl(env: NodeJS.ProcessEnv): string {
  const url = env.DATABASE_URL ?? "";
  if (!/^postgres(ql)?:\/\//.test(url))
    throw new Error("DATABASE_URL precisa ser um endereço postgresql://.");
  const { hostname, searchParams } = URL.parse(url) ?? {};
  // O driver daria preferência a ele, e a conferência abaixo olharia para a máquina errada.
  if (searchParams?.has("host")) throw new Error("DATABASE_URL não pode ter o parâmetro host.");
  // Nome sem ponto só existe na rede local. No endereço repetido, o driver usa o último valor.
  const isLocal =
    hostname !== undefined && (/^[^.:]*$/.test(hostname) || ["127.0.0.1", "[::1]"].includes(hostname));
  if (!isLocal && searchParams?.getAll("sslmode").at(-1) !== "verify-full")
    throw new Error("DATABASE_URL em outra máquina precisa terminar com ?sslmode=verify-full.");
  return url;
}

/** O guarda de gasto não recebe chave nenhuma: só o nome do serviço que ele pode fechar. */
export function loadGuardConfig(env: NodeJS.ProcessEnv): ServerConfig & { service: string } {
  const service = env.BFF_SERVICE ?? "";
  if (!/^projects\/[a-z0-9-]+\/locations\/[a-z0-9-]+\/services\/[a-z0-9-]+$/.test(service))
    throw new Error(
      "BFF_SERVICE precisa ter o formato projects/<projeto>/locations/<região>/services/<serviço>.",
    );
  return { ...loadServerConfig(env), service };
}
