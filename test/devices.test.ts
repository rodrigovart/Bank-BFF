import assert from "node:assert/strict";
import { test } from "node:test";
import { newCode, newToken, readCode, showCode } from "../src/devices/devices.ts";
import { CODE, fakeData, fakeDevices, TOKEN, testApp } from "./support/app.ts";

const pair = (payload: object, devices = fakeDevices) =>
  testApp(fakeData, false, devices).inject({ method: "POST", url: "/v1/devices", payload });

test("o código aceita o jeito de digitar", () => {
  const code = newCode();
  assert.match(code, /^[2-9A-HJKMNP-TV-Z]{12}$/);
  for (const typed of [showCode(code), ` ${showCode(code).toLowerCase()} `, code])
    assert.equal(readCode(typed), code);
  assert.notEqual(newCode(), newCode());
  assert.notEqual(newToken(), newToken());
});

test("parear devolve a chave, e nada além dela", async () => {
  const response = await pair({ code: showCode(CODE).toLowerCase(), name: "iPhone do José" });
  assert.equal(response.statusCode, 201);
  assert.deepEqual(response.json(), { token: TOKEN });
  assert.equal(response.headers["cache-control"], "no-store");
});

test("o nome aceita acento, aspas e emoji, até 60 caracteres", async () => {
  for (const name of ["iPhone do José", "iPhone “novo” ❤️", "📱", "é".repeat(60), "📱".repeat(60)])
    assert.equal((await pair({ code: CODE, name })).statusCode, 201, name);
});

test("código errado é 401", async () => {
  assert.equal((await pair({ code: "ERRADO", name: "iPhone" })).statusCode, 401);
});

for (const body of [
  {},
  { code: CODE },
  { code: "", name: "x" },
  { code: "x".repeat(21), name: "x" },
  { code: CODE, name: "" },
  { code: CODE, name: "  " },
  { code: CODE, name: "\u3164\u2800" },
  { code: CODE, name: "a\u2028b" },
  { code: CODE, name: "x".repeat(61) },
  { code: CODE, name: "a\u001b[2J" },
]) {
  test(`recusa o pareamento com ${JSON.stringify(body)}`, async () => {
    assert.equal((await pair(body)).statusCode, 400);
  });
}

test("corpo grande demais é recusado", async () => {
  assert.equal((await pair({ code: CODE, name: "x", extra: "x".repeat(2000) })).statusCode, 413);
});

test("sem o banco de dados, a chave não é dada como inválida", async () => {
  const devices = {
    ...fakeDevices,
    authenticate: async () => {
      throw new Error("senha do banco: 1234");
    },
  };
  const app = testApp(fakeData, false, devices);
  const response = await app.inject({ url: "/v1/home", headers: { authorization: `Bearer ${TOKEN}` } });
  assert.equal(response.statusCode, 503);
  assert.ok(!response.body.includes("1234"));
  // O que nem parece uma chave não chega ao banco.
  const { statusCode } = await app.inject({ url: "/v1/home", headers: { authorization: "Bearer x" } });
  assert.equal(statusCode, 401);
});

test("sem o banco de dados, parear pede para tentar de novo, sem o motivo", async () => {
  const devices = {
    ...fakeDevices,
    pair: async () => {
      throw new Error("senha do banco: 1234");
    },
  };
  const response = await pair({ code: CODE, name: "iPhone" }, devices);
  assert.equal(response.statusCode, 503);
  assert.ok(!response.body.includes("1234"));
});

const askForCode = (devices = fakeDevices, authorization = `Bearer ${TOKEN}`) =>
  testApp(fakeData, false, devices).inject({
    method: "POST",
    url: "/v1/devices/codes",
    headers: { authorization },
  });

test("um aparelho pareado gera o código para outro", async () => {
  const response = await askForCode();
  assert.equal(response.statusCode, 201);
  assert.deepEqual(response.json(), { code: showCode(CODE), expiresInSeconds: 600 });
  assert.equal(response.headers["cache-control"], "no-store");
  assert.equal((await pair({ code: response.json().code, name: "iPad" })).statusCode, 201);
});

test("sem a chave de um aparelho, nenhum código é aberto", async () => {
  let opened = 0;
  const devices = {
    ...fakeDevices,
    openPairingFrom: async () => {
      opened += 1;
      return CODE;
    },
  };
  for (const authorization of ["", "Bearer x", `Bearer ${"x".repeat(43)}`])
    assert.equal((await askForCode(devices, authorization)).statusCode, 401, authorization);
  // Abrir um código cancela o anterior: um estranho impediria o dono de parear.
  assert.equal(opened, 0);
});

test("sem o banco de dados, gerar o código pede para tentar de novo, sem o motivo", async () => {
  const devices = {
    ...fakeDevices,
    openPairingFrom: async () => {
      throw new Error("senha do banco: 1234");
    },
  };
  const response = await askForCode(devices);
  assert.equal(response.statusCode, 503);
  assert.ok(!response.body.includes("1234"));
});

test("cancelado enquanto pedia, o aparelho não recebe código", async () => {
  assert.equal((await askForCode({ ...fakeDevices, openPairingFrom: async () => null })).statusCode, 401);
});
