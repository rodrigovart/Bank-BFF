import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeData, testApp } from "./support/app.ts";

type Operation = { summary?: string; security?: unknown[]; responses: Record<string, unknown> };

test("a documentação descreve todas as rotas, e as de dados pedem a chave", async () => {
  const app = testApp(fakeData, true);
  const response = await app.inject("/docs/json");
  assert.equal(response.statusCode, 200);
  const { paths } = response.json<{ paths: Record<string, Record<string, Operation>> }>();
  assert.deepEqual(Object.keys(paths).sort(), [
    "/health",
    "/v1/banks",
    "/v1/budget",
    "/v1/budget/categories/{id}",
    "/v1/categories",
    "/v1/categories/{id}",
    "/v1/devices",
    "/v1/devices/codes",
    "/v1/entry-options",
    "/v1/home",
    "/v1/recurring-bills",
    "/v1/recurring-bills/suggestion/dismissal",
    "/v1/recurring-bills/{id}",
    "/v1/recurring-bills/{id}/payment",
    "/v1/statement",
    "/v1/statement/search",
    "/v1/transactions",
    "/v1/transactions/{id}",
    "/v1/transactions/{id}/choices",
    "/v1/year",
  ]);
  for (const [path, operations] of Object.entries(paths)) {
    for (const operation of Object.values(operations)) {
      assert.ok(operation.summary, path);
      if (path === "/health" || path === "/v1/devices") continue;
      assert.deepEqual(operation.security, [{ key: [] }], path);
      assert.ok(operation.responses[401], path);
    }
  }
  assert.equal((await app.inject("/docs/")).statusCode, 200);
  assert.equal((await app.inject("/v1/home")).statusCode, 401);
});

test("desligada, a página não existe", async () => {
  for (const url of ["/docs", "/docs/", "/docs/json"]) {
    assert.equal((await testApp().inject(url)).statusCode, 404);
  }
});

test("a página não responde a outro nome de servidor, como o de um site ou proxy", async () => {
  const app = testApp(fakeData, true);
  for (const url of ["/docs", "/docs/", "/docs/json", "/docs/static/index.html"]) {
    assert.equal((await app.inject({ url, headers: { host: "site.test:3000" } })).statusCode, 404, url);
  }
  assert.equal(
    (await app.inject({ url: "/docs/json", headers: { host: "127.0.0.1:3000" } })).statusCode,
    200,
  );
});
