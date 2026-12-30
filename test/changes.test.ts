import assert from "node:assert/strict";
import { test } from "node:test";
import { bankApi } from "../src/adapters/bank-api/client.ts";
import { fakeDevices, TOKEN, testApp } from "./support/app.ts";

const ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const headers = { authorization: `Bearer ${TOKEN}` };
const category = { name: "Bichos", symbol: "pets", monthlyLimitCents: null };
const entry = {
  id: ID,
  description: "Feira",
  amountCents: 100,
  direction: "out",
  categoryId: "groceries",
  accountId: null,
  day: "2026-01-10",
  repeatsMonthly: false,
};
const bill = {
  name: "Aluguel",
  amountCents: 100,
  amountVaries: false,
  dayOfMonth: 31,
  categoryId: "rent",
  accountId: ID,
};

type Call = ["POST" | "PUT" | "DELETE", string, object?];
/** As rotas daqui têm hoje os mesmos caminhos e corpos das da Bank-API. */
const CHANGES: Call[] = [
  ["POST", "/v1/categories", { id: ID, ...category }],
  ["PUT", "/v1/categories/rent", category],
  ["DELETE", "/v1/categories/gifts?moveTo=other"],
  ["POST", "/v1/transactions", entry],
  ["PUT", `/v1/transactions/${ID}/choices`, { categoryId: "rent", countsInTotals: false, placeRule: "set" }],
  ["DELETE", `/v1/transactions/${ID}`],
  ["POST", "/v1/recurring-bills", { id: ID, ...bill }],
  ["PUT", `/v1/recurring-bills/${ID}`, bill],
  ["DELETE", `/v1/recurring-bills/${ID}`],
  ["PUT", `/v1/recurring-bills/${ID}/payment`, { isPaid: true }],
  ["POST", "/v1/recurring-bills/suggestion/dismissal", { name: "Cinema" }],
];

/** O BFF de verdade, com uma Bank-API que responde sempre a mesma coisa. */
function appWith(answer: () => Response | Promise<Response>) {
  const sent: [string | undefined, string, unknown][] = [];
  const api = bankApi({ url: "http://127.0.0.1:3001", key: "chave" }, async (input, init = {}) => {
    const { pathname, search } = new URL(String(input));
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer chave");
    assert.equal(init.redirect, "error");
    assert.ok(init.signal);
    sent.push([init.method, pathname + search, init.body ? JSON.parse(String(init.body)) : undefined]);
    return answer();
  });
  const app = testApp(api, false, fakeDevices, api);
  const send = ([method, url, payload]: Call, extra: object = { headers }) =>
    app.inject({ method, url, ...(payload && { payload }), ...extra });
  return { send, sent };
}

test("cada mudança chega à Bank-API como foi pedida, e só de aparelho pareado", async () => {
  const { send, sent } = appWith(() => new Response(null, { status: 204 }));
  for (const call of CHANGES) assert.equal((await send(call, {})).statusCode, 401, call.join(" "));
  assert.deepEqual(sent, []);
  for (const call of CHANGES) assert.equal((await send(call)).statusCode, 204, call.join(" "));
  assert.deepEqual(
    sent,
    CHANGES.map(([method, url, body]) => [method, url, body]),
  );
});

test("a recusa da Bank-API chega ao app com a mensagem dela", async () => {
  for (const status of [404, 409, 422]) {
    const { send } = appWith(() => Response.json({ error: "Já existe uma categoria." }, { status }));
    const response = await send(CHANGES[0] ?? assert.fail());
    assert.equal(response.statusCode, status);
    assert.deepEqual(response.json(), { error: "Já existe uma categoria." });
  }
});

test("falha da Bank-API pede para tentar de novo, sem dizer o motivo", async () => {
  const answers = [
    () => Promise.reject(new Error("connect 10.0.0.1")),
    () => Response.json({ error: "chave errada" }, { status: 401 }),
    () => Response.json({ error: "detalhe" }, { status: 400 }),
    () => new Response("detalhe", { status: 500 }),
    () => new Response("detalhe", { status: 409 }),
    () => Response.json({ error: "x".repeat(201) }, { status: 409 }),
  ];
  for (const answer of answers) {
    const response = await appWith(answer).send(CHANGES[3] ?? assert.fail());
    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.json(), { error: "Não foi possível salvar agora. Tente de novo." });
  }
});

test("entrada fora do formato não chega à Bank-API", async () => {
  const { send, sent } = appWith(() => new Response(null, { status: 204 }));
  const wrong: Call[] = [
    ["POST", "/v1/categories", { id: "rent", ...category }],
    ["POST", "/v1/categories", { id: ID, name: "Bichos", symbol: "pets" }],
    ["PUT", "/v1/categories/..%2Fbanks", category],
    ["DELETE", "/v1/categories/gifts"],
    ["POST", "/v1/transactions", { ...entry, amountCents: 0 }],
    ["POST", "/v1/transactions", { ...entry, amountCents: 1.5 }],
    ["POST", "/v1/transactions", { ...entry, amountCents: 1e15 }],
    ["POST", "/v1/transactions", { ...entry, day: "2026-02-31" }],
    ["POST", "/v1/transactions", { ...entry, accountId: "" }],
    ["POST", "/v1/transactions", { ...entry, id: `urn:uuid:${ID}` }],
    ["POST", "/v1/recurring-bills", { id: ID, ...bill, dayOfMonth: 0 }],
    ["PUT", `/v1/recurring-bills/${ID}/payment`, {}],
  ];
  for (const call of wrong) assert.equal((await send(call)).statusCode, 400, JSON.stringify(call));
  const huge = await send(["POST", "/v1/transactions", { ...entry, description: "x".repeat(5000) }]);
  assert.equal(huge.statusCode, 413);
  assert.deepEqual(sent, []);
});

test("campo a mais não é repassado à Bank-API", async () => {
  const { send, sent } = appWith(() => new Response(null, { status: 204 }));
  for (const [method, url, body] of CHANGES) {
    if (body) await send([method, url, { ...body, isManual: false }]);
  }
  assert.deepEqual(
    sent.map(([, , body]) => body),
    CHANGES.flatMap(([, , body]) => (body ? [body] : [])),
  );
});
