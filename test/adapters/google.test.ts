import assert from "node:assert/strict";
import { test } from "node:test";
import { bankApi } from "../../src/adapters/bank-api/client.ts";
import { googleIdentity } from "../../src/adapters/google/metadata.ts";
import { googlePublicAccess } from "../../src/adapters/google/public-access.ts";
import { BankDataError } from "../../src/screens/bank-data.ts";

const API = "https://api.test";
const SERVICE = "projects/p/locations/southamerica-east1/services/bank-bff";
const NOW = Date.parse("2026-01-15T12:00:00Z");
const idToken = (expiresInMinutes: number) =>
  `x.${Buffer.from(JSON.stringify({ exp: NOW / 1000 + expiresInMinutes * 60 })).toString("base64url")}.y`;

type Call = { url: URL; init: RequestInit };
function fake(answer: (call: Call) => Response) {
  const calls: Call[] = [];
  const fetcher: typeof fetch = async (input, init = {}) => {
    const call = { url: new URL(String(input)), init };
    calls.push(call);
    return answer(call);
  };
  return { calls, fetcher };
}

test("pede a identidade para a Bank-API e a reaproveita até perto de vencer", async () => {
  let minutes = 60;
  let now = NOW;
  const { calls, fetcher } = fake(() => new Response(idToken(minutes)));
  const identity = googleIdentity(API, fetcher, () => now);

  assert.equal(await identity(), idToken(60));
  now += 54 * 60_000;
  assert.equal(await identity(), idToken(60));
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url.hostname, "metadata.google.internal");
  assert.equal(calls[0]?.url.searchParams.get("audience"), API);
  assert.deepEqual(calls[0]?.init.headers, { "metadata-flavor": "Google" });

  now += 60_000;
  minutes = 115;
  assert.equal(await identity(), idToken(115));
  assert.equal(calls.length, 2);
});

test("várias chamadas juntas renovam a identidade uma vez só, e uma falha não fica guardada", async () => {
  let status = 500;
  const { calls, fetcher } = fake(() => new Response(idToken(60), { status }));
  const identity = googleIdentity(API, fetcher, () => NOW);
  const failed = await Promise.allSettled([identity(), identity(), identity()]);
  assert.deepEqual(new Set(failed.map((result) => result.status)), new Set(["rejected"]));
  assert.equal(calls.length, 1);

  status = 200;
  await Promise.all([identity(), identity(), identity()]);
  assert.equal(calls.length, 2);
});

test("a chamada leva a identidade e a chave, cada uma no seu cabeçalho", async () => {
  const { calls, fetcher } = fake(() => Response.json({ banks: [] }));
  await bankApi({ url: API, key: "chave" }, fetcher, async () => "identidade").banks();
  assert.deepEqual(calls[0]?.init.headers, {
    authorization: "Bearer chave",
    "x-serverless-authorization": "Bearer identidade",
  });
});

for (const [name, answer] of [
  ["recusada", () => new Response("detalhe interno", { status: 500 })],
  ["fora do formato", () => new Response("texto qualquer")],
] as const) {
  test(`identidade ${name} vira falha da Bank-API, que nem é chamada`, async () => {
    const { calls, fetcher } = fake(answer);
    const data = bankApi({ url: API, key: "chave" }, fetcher, googleIdentity(API, fetcher));
    await assert.rejects(data.banks(), BankDataError);
    assert.equal(calls.length, 1);
  });
}

/** Guarda uma política de acesso, como o Google faz. */
function fakeCloudRun(policy: unknown, status = 200) {
  const written: unknown[] = [];
  const { calls, fetcher } = fake(({ url, init }) => {
    if (url.hostname === "metadata.google.internal") return Response.json({ access_token: "acesso" });
    if (init.method === "POST") {
      written.push(JSON.parse(String(init.body)));
      return new Response("{}", { status });
    }
    return Response.json(policy);
  });
  return { calls, written, access: googlePublicAccess(SERVICE, fetcher) };
}

test("fecha o acesso público e mantém os outros", async () => {
  const invoker = "roles/run.invoker";
  const { access, calls, written } = fakeCloudRun({
    version: 1,
    etag: "e1",
    bindings: [
      { role: invoker, members: ["allUsers", "serviceAccount:x"] },
      { role: "roles/run.viewer", members: ["allAuthenticatedUsers"] },
      { role: "roles/run.admin", members: ["user:dono"] },
    ],
  });
  assert.equal(await access.close(), true);
  // O `etag` impede de escrever por cima de uma mudança feita no meio.
  assert.deepEqual(written, [
    {
      policy: {
        version: 1,
        etag: "e1",
        bindings: [
          { role: invoker, members: ["serviceAccount:x"] },
          { role: "roles/run.admin", members: ["user:dono"] },
        ],
      },
    },
  ]);
  assert.deepEqual(
    calls.slice(1).map(({ url }) => `${url.origin}${url.pathname}`),
    [
      `https://run.googleapis.com/v2/${SERVICE}:getIamPolicy`,
      `https://run.googleapis.com/v2/${SERVICE}:setIamPolicy`,
    ],
  );
});

test("já fechado, não escreve nada", async () => {
  for (const policy of [{ etag: "e1" }, { bindings: [{ role: "r", members: ["user:dono"] }] }]) {
    const { access, written } = fakeCloudRun(policy);
    assert.equal(await access.close(), false);
    assert.deepEqual(written, []);
  }
});

test("não conseguir fechar é erro, e não silêncio", async () => {
  const open = { bindings: [{ role: "r", members: ["allUsers"] }] };
  await assert.rejects(fakeCloudRun(open, 403).access.close(), /403/);
  await assert.rejects(fakeCloudRun({ bindings: "?" }).access.close());
});
