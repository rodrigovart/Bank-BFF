import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config.ts";

const APP_KEY = "chave-falsa-do-app-com-32-caracteres";
const BANK_API_KEY = "chave-falsa-da-api-com-32-caracteres";
const required = { APP_KEY, BANK_API_KEY, BANK_API_URL: "http://127.0.0.1:3001" };
const secrets = {
  appKey: APP_KEY,
  bankApi: { url: "http://127.0.0.1:3001", key: BANK_API_KEY },
  docs: false,
};

test("sem ambiente, atende só a própria máquina", () => {
  assert.deepEqual(loadConfig(required), { host: "127.0.0.1", port: 3000, logLevel: "info", ...secrets });
});

test("usa os valores do ambiente", () => {
  const config = loadConfig({ ...required, HOST: "0.0.0.0", PORT: "8080", LOG_LEVEL: "warn" });
  assert.deepEqual(config, { host: "0.0.0.0", port: 8080, logLevel: "warn", ...secrets });
});

for (const PORT of ["abc", "-1", "80.5", "65536", "0x10"]) {
  test(`recusa a porta ${PORT}`, () => {
    assert.throws(() => loadConfig({ ...required, PORT }), /PORT/);
  });
}

test("recusa um nível de log desconhecido", () => {
  assert.throws(() => loadConfig({ ...required, LOG_LEVEL: "tudo" }), /LOG_LEVEL/);
});

for (const name of ["APP_KEY", "BANK_API_KEY"]) {
  test(`exige ${name} longa, sem repeti-la no erro`, () => {
    for (const value of ["", "curta"]) {
      assert.throws(
        () => loadConfig({ ...required, [name]: value }),
        (error: Error) => error.message.includes(name) && !error.message.includes("curta"),
      );
    }
  });
}

test("a chave do app não pode abrir a Bank-API", () => {
  assert.throws(() => loadConfig({ ...required, APP_KEY: BANK_API_KEY }), /diferentes/);
});

test("a chave da Bank-API só passa por https, ou na própria máquina", () => {
  assert.equal(loadConfig({ ...required, BANK_API_URL: "https://api.test" }).bankApi.url, "https://api.test");
  for (const BANK_API_URL of [
    "",
    "api.test",
    "http://api.test",
    "http://localhost.api.test",
    "file:///x",
    "https://api.test/v1",
  ]) {
    assert.throws(() => loadConfig({ ...required, BANK_API_URL }), /BANK_API_URL/);
  }
});

test("a documentação só liga na própria máquina", () => {
  assert.equal(loadConfig({ ...required, DOCS: "true" }).docs, true);
  assert.throws(() => loadConfig({ ...required, DOCS: "true", HOST: "0.0.0.0" }), /DOCS/);
});
