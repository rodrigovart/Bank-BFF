import type { PublicAccess } from "../../spending/guard.ts";
import { googleAccessToken } from "./metadata.ts";

const TIMEOUT_MS = 20_000;
const PUBLIC = ["allUsers", "allAuthenticatedUsers"];

type Binding = { members: string[] };

/** Fecha um serviço do Cloud Run para a internet. Chamada sem permissão é recusada pelo Google e não é cobrada. */
export function googlePublicAccess(service: string, fetcher: typeof fetch = fetch): PublicAccess {
  async function call(action: string, signal: AbortSignal, token: string, body?: unknown): Promise<unknown> {
    const response = await fetcher(`https://run.googleapis.com/v2/${service}:${action}`, {
      method: body ? "POST" : "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal,
    });
    if (response.ok) return response.json();
    await response.body?.cancel();
    throw new Error(`O Cloud Run respondeu ${response.status} a ${action.split("?")[0]}.`);
  }

  return {
    async close() {
      const signal = AbortSignal.timeout(TIMEOUT_MS);
      const token = await googleAccessToken(fetcher, signal);
      // Sem pedir a versão 3, uma permissão com condição voltaria incompleta e seria regravada sem ela.
      const policy = await call("getIamPolicy?options.requestedPolicyVersion=3", signal, token);
      const bindings = bindingsOf(policy);
      const closed = bindings
        .map((binding) => ({ ...binding, members: binding.members.filter((name) => !PUBLIC.includes(name)) }))
        .filter(({ members }) => members.length > 0);
      if (
        closed.length === bindings.length &&
        closed.every((b, i) => b.members.length === bindings[i]?.members.length)
      )
        return false;
      await call("setIamPolicy", signal, token, { policy: { ...(policy as object), bindings: closed } });
      return true;
    },
  };
}

function bindingsOf(policy: unknown): Binding[] {
  if (typeof policy !== "object" || policy === null) throw new Error("A política de acesso veio vazia.");
  if (!("bindings" in policy)) return [];
  const { bindings } = policy;
  if (!Array.isArray(bindings) || !bindings.every((binding) => Array.isArray(binding?.members)))
    throw new Error("A política de acesso veio fora do formato.");
  return bindings;
}
