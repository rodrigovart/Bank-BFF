/** Endereço que só existe dentro do Google Cloud. É ele que diz quem é o serviço, sem chave guardada. */
const ACCOUNT = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/";
/** Folga para a identidade não vencer no caminho. */
const MARGIN_MS = 5 * 60_000;

export type Identity = (signal: AbortSignal) => Promise<string>;

async function ask(path: string, fetcher: typeof fetch, signal: AbortSignal): Promise<string> {
  const response = await fetcher(new URL(path, ACCOUNT), {
    headers: { "metadata-flavor": "Google" },
    redirect: "error",
    signal,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`O servidor de metadados respondeu ${response.status}.`);
  return text;
}

/** Prova para outro serviço do Google Cloud, o `audience`, quem está chamando. */
export function googleIdentity(audience: string, fetcher: typeof fetch = fetch, now = Date.now): Identity {
  let current = { token: "", expiresAt: 0 };
  return async (signal) => {
    if (now() < current.expiresAt - MARGIN_MS) return current.token;
    const token = await ask(`identity?audience=${encodeURIComponent(audience)}`, fetcher, signal);
    current = { token, expiresAt: expirationOf(token) };
    return token;
  };
}

function expirationOf(token: string): number {
  const claims: unknown = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());
  if (typeof claims === "object" && claims && "exp" in claims && typeof claims.exp === "number")
    return claims.exp * 1000;
  throw new Error("A identidade veio sem validade.");
}

/** Dá acesso às APIs do Google com as permissões da conta do serviço. */
export async function googleAccessToken(fetcher: typeof fetch, signal: AbortSignal): Promise<string> {
  const body: unknown = JSON.parse(await ask("token", fetcher, signal));
  if (typeof body === "object" && body && "access_token" in body && typeof body.access_token === "string")
    return body.access_token;
  throw new Error("O servidor de metadados não devolveu o acesso.");
}
