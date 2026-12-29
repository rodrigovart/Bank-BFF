import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app.ts";

test("GET /health responde que está de pé", async () => {
  const response = await buildApp({ logLevel: "silent" }).inject("/health");
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "ok" });
});

test("erro interno não revela o detalhe", async () => {
  const app = buildApp({ logLevel: "silent" });
  app.get("/falha", async () => {
    throw new Error("senha do banco: 1234");
  });

  const response = await app.inject("/falha");
  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.json(), { error: "Erro interno." });
});

test("erro de quem chamou mantém o status", async () => {
  const app = buildApp({ logLevel: "silent" });
  app.post("/eco", async (request) => request.body);

  const response = await app.inject({
    method: "POST",
    url: "/eco",
    headers: { "content-type": "application/json" },
    payload: "{",
  });
  assert.equal(response.statusCode, 400);
});
