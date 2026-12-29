import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeData, testApp } from "./support/app.ts";

type Operation = { summary?: string; security?: unknown[]; responses: Record<string, unknown> };

test("a documentação descreve todas as rotas, e as de dados pedem a chave", async () => {
  const app = testApp(fakeData, true);
  const response = await app.inject("/docs/json");
  assert.equal(response.statusCode, 200);
  const { paths } = response.json<{ paths: Record<string, { get: Operation }> }>();
  assert.deepEqual(Object.keys(paths).sort(), ["/health", "/v1/home", "/v1/statement"]);
  for (const [path, { get }] of Object.entries(paths)) {
    assert.ok(get.summary, path);
    if (path === "/health") continue;
    assert.deepEqual(get.security, [{ key: [] }], path);
    assert.ok(get.responses[401], path);
  }
  assert.equal((await app.inject("/docs/")).statusCode, 200);
  assert.equal((await app.inject("/v1/home")).statusCode, 401);
});

test("desligada, a página não existe", async () => {
  for (const url of ["/docs", "/docs/", "/docs/json"]) {
    assert.equal((await testApp().inject(url)).statusCode, 404);
  }
});
