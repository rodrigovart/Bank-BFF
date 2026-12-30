import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { logBodies, MAX_LINE_BYTES } from "../src/routes/log-bodies.ts";
import { CODE, fakeData, loggedApp, TOKEN } from "./support/app.ts";

const headers = { authorization: `Bearer ${TOKEN}` };

const bodiesIn = (lines: string[]) =>
  lines.map((line) => JSON.parse(line)).filter(({ msg }) => msg === "Corpo da chamada");

test("ligado, o log tem o que a rota recebeu e respondeu", async () => {
  const { app, lines } = loggedApp(true);
  const payload = { text: "loja" };
  const response = await app.inject({ method: "POST", url: "/v1/statement/search", headers, payload });

  const [entry, ...others] = bodiesIn(lines);
  assert.equal(others.length, 0);
  assert.equal(entry.method, "POST");
  assert.equal(entry.url, "/v1/statement/search");
  assert.equal(entry.status, 200);
  assert.deepEqual(entry.requestBody, payload);
  assert.deepEqual(entry.responseBody, response.json());
});

test("a recusa também mostra o que chegou", async () => {
  const { app, lines } = loggedApp(true);
  const payload = { text: "" };
  const response = await app.inject({ method: "POST", url: "/v1/statement/search", headers, payload });
  assert.equal(response.statusCode, 400);
  const [entry] = bodiesIn(lines);
  assert.equal(entry.status, 400);
  assert.deepEqual(entry.requestBody, payload);
  assert.deepEqual(entry.responseBody, response.json());
});

test("desligado, nenhum corpo vai para o log", async () => {
  const { app, lines } = loggedApp(false);
  await app.inject({ url: "/v1/statement?month=2026-01", headers });
  assert.ok(lines.length > 0);
  assert.ok(!lines.join("").includes("Loja X"));
});

test("chave de aparelho e código de pareamento nunca vão para o log", async () => {
  const { app, lines } = loggedApp(true);
  const payload = { code: CODE, name: "iPhone" };
  const paired = await app.inject({ method: "POST", url: "/v1/devices", payload });
  assert.equal(paired.statusCode, 201);
  const opened = await app.inject({ method: "POST", url: "/v1/devices/codes", headers });
  assert.equal(opened.statusCode, 201);
  await app.inject({ url: "/v1/home", headers });
  await app.inject({ url: "/v1/home", headers: { authorization: "Bearer chave-errada" } });

  const log = lines.join("");
  assert.equal(bodiesIn(lines).length, 2);
  for (const secret of [TOKEN, CODE, opened.json().code, "chave-errada"]) assert.ok(!log.includes(secret));
});

test("corpo grande demais para uma linha entra inteiro, em partes", async () => {
  const [first] = await fakeData.transactions("", "");
  assert.ok(first);
  const description = 'Açaí "da praça" 🍧 '.repeat(20);
  const many = Array.from({ length: 400 }, (_, i) => ({ ...first, id: `t${i}`, description }));
  const { app, lines } = loggedApp(true, { ...fakeData, transactions: async () => many });
  const response = await app.inject({ url: "/v1/statement?month=2026-01", headers });

  const parts = bodiesIn(lines);
  assert.ok(parts.length > 1);
  assert.deepEqual(
    parts.map(({ part, parts: total, status }) => [part, total, status]),
    parts.map((_, i) => [i + 1, parts.length, 200]),
  );
  assert.deepEqual(JSON.parse(parts.map(({ text }) => text).join("")).responseBody, response.json());
  assert.ok(lines.every((line) => Buffer.byteLength(line) <= MAX_LINE_BYTES));
});

test("o corte entre duas partes não quebra um emoji", async () => {
  // Com um caractere a mais no segundo, algum corte cai no meio de um emoji se a conta for por metades.
  const [first] = await fakeData.transactions("", "");
  assert.ok(first);
  const many = ["", "x"].map((start, i) => ({
    ...first,
    id: `t${i}`,
    description: start + "😀".repeat(40_000),
  }));
  const { app, lines } = loggedApp(true, { ...fakeData, transactions: async () => many });
  const response = await app.inject({ url: "/v1/statement?month=2026-01", headers });

  const texts: string[] = bodiesIn(lines).map(({ text }) => text);
  assert.ok(texts.length > 1);
  assert.ok(texts.every((text) => text.isWellFormed()));
  assert.deepEqual(JSON.parse(texts.join("")).responseBody, response.json());
  assert.ok(lines.every((line) => Buffer.byteLength(line) <= MAX_LINE_BYTES));
});

test("CPF e campo de chave entram escondidos", async () => {
  const { app, lines } = loggedApp(true);
  const names = ["Pix 123.456.789-09 Fulano", "Pix 12345678909"];
  for (const text of names)
    await app.inject({ method: "POST", url: "/v1/statement/search", headers, payload: { text } });
  const url = "/v1/statement/search";
  await app.inject({
    method: "POST",
    url,
    headers,
    payload: { token: "segredo-x", nested: [{ itemId: "segredo-y" }] },
  });

  const log = lines.join("");
  for (const secret of ["123.456.789-09", "12345678909", "segredo-x", "segredo-y"])
    assert.ok(!log.includes(secret));
  assert.equal(bodiesIn(lines)[0].requestBody.text, "Pix [oculto] Fulano");
});

test("resposta que não é JSON sai inteira para quem chamou e fica fora do log", async () => {
  const lines: string[] = [];
  const app = Fastify({ logger: { stream: { write: (line: string) => lines.push(line) } } });
  logBodies(app);
  app.get("/texto", async () => "segredo-z");
  assert.equal((await app.inject("/texto")).payload, "segredo-z");
  assert.equal(bodiesIn(lines)[0].responseBody, "[não é JSON]");
  assert.ok(!lines.join("").includes("segredo-z"));
});
