import assert from "node:assert/strict";
import { test } from "node:test";
import { bankApi } from "../../src/adapters/bank-api/client.ts";
import { BankDataError } from "../../src/screens/bank-data.ts";
import { fakeData } from "../support/app.ts";

const KEY = "chave-secreta";
const [transaction] = await fakeData.transactions("", "");

function fakeApi(answer: (url: URL) => Response | Promise<Response>) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const data = bankApi({ url: "http://127.0.0.1:3001", key: KEY }, async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    return answer(url);
  });
  return { data, calls };
}

test("apresenta a chave, com tempo limite e sem seguir redirecionamento", async () => {
  const { data, calls } = fakeApi(() => Response.json({ banks: [] }));
  await data.banks();
  assert.deepEqual(calls[0]?.init.headers, { authorization: `Bearer ${KEY}` });
  assert.equal(calls[0]?.init.redirect, "error");
  assert.ok(calls[0]?.init.signal);
});

test("junta as páginas até a última", async () => {
  const { data, calls } = fakeApi((url) =>
    Response.json({
      transactions: [transaction],
      next: url.searchParams.has("after") ? null : "2026-01-10_x",
    }),
  );
  assert.deepEqual(await data.transactions("2026-01-01", "2026-01-31"), [transaction, transaction]);
  assert.deepEqual(
    calls.map(({ url }) => url.search),
    ["?from=2026-01-01&to=2026-01-31", "?from=2026-01-01&to=2026-01-31&after=2026-01-10_x"],
  );
});

test("paginação sem fim é interrompida", async () => {
  const { data, calls } = fakeApi(() => Response.json({ transactions: [], next: "x" }));
  await assert.rejects(data.transactions("2026-01-01", "2026-01-31"), BankDataError);
  assert.equal(calls.length, 20);
});

test("o tempo limite vale para a leitura inteira, e não para cada página", async () => {
  const { data, calls } = fakeApi(() => Response.json({ transactions: [], next: "x" }));
  await assert.rejects(data.transactions("2026-01-01", "2026-01-31"), BankDataError);
  assert.ok(calls[0]?.init.signal);
  assert.equal(new Set(calls.map(({ init }) => init.signal)).size, 1);
});

test("lê contas e cartões, e só o que as telas usam", async () => {
  const common = { name: "X", currency: "BRL", extra: "não passa" };
  const accounts = [
    { ...common, id: "c", kind: "checking", balanceCents: -5, removedAt: null },
    {
      ...common,
      id: "k",
      kind: "credit_card",
      limitCents: 10,
      usedLimitCents: null,
      removedAt: "2026-01-01T00:00:00Z",
    },
  ];
  const { data } = fakeApi(() =>
    Response.json({ banks: [{ bank: "x", state: "outdated", lastUpdatedAt: null, accounts }] }),
  );
  const kept = { name: "X", currency: "BRL" };
  assert.deepEqual(await data.banks(), [
    {
      bank: "x",
      state: "outdated",
      lastUpdatedAt: null,
      accounts: [
        { ...kept, id: "c", kind: "checking", balanceCents: -5, isRemoved: false },
        { ...kept, id: "k", kind: "credit_card", limitCents: 10, usedLimitCents: null, isRemoved: true },
      ],
    },
  ]);
});

for (const [name, answer] of Object.entries({
  "erro de rede": () => Promise.reject(new Error("connect 10.0.0.1 dado-secreto")),
  "status 500": () => new Response("dado-secreto", { status: 500 }),
  "corpo que não é JSON": () => new Response("dado-secreto"),
  "valor quebrado": () =>
    Response.json({ transactions: [{ ...transaction, amountCents: 10.5 }], next: null }),
  "propósito desconhecido": () =>
    Response.json({ transactions: [{ ...transaction, purpose: "dado-secreto" }], next: null }),
})) {
  test(`${name} vira falha da API, sem dado na mensagem`, async () => {
    await assert.rejects(fakeApi(answer).data.transactions("2026-01-01", "2026-01-31"), (error: Error) => {
      assert.ok(error instanceof BankDataError);
      assert.doesNotMatch(error.message, /secret|10\.0|10\.5/);
      return true;
    });
  });
}

test("a busca olha todos os meses e diz se há mais", async () => {
  const { data, calls } = fakeApi(() => Response.json({ transactions: [transaction], hasMore: true }));
  assert.deepEqual(await data.search("pão & café", 200), { transactions: [transaction], hasMore: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url.href, "http://127.0.0.1:3001/v1/transactions/search");
  assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), { text: "pão & café", limit: 200 });
  await assert.rejects(
    fakeApi(() => new Response("detalhe", { status: 500 })).data.search("x", 1),
    BankDataError,
  );
  const months = fakeApi(() => Response.json({ months: ["2026-01"] }));
  assert.deepEqual(await months.data.months(), ["2026-01"]);
  for (const month of [1, "", "2026-1", "2026-13"])
    await assert.rejects(fakeApi(() => Response.json({ months: [month] })).data.months(), BankDataError);
});
