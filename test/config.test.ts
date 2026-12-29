import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig, loadDatabaseUrl } from "../src/config.ts";

const BANK_API_KEY = "chave-falsa-da-api-com-32-caracteres";
const required = { BANK_API_KEY, BANK_API_URL: "http://127.0.0.1:3001" };
const secrets = {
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

test("exige BANK_API_KEY longa, sem repeti-la no erro", () => {
  for (const value of ["", "curta"]) {
    assert.throws(
      () => loadConfig({ ...required, BANK_API_KEY: value }),
      (error: Error) => error.message.includes("BANK_API_KEY") && !error.message.includes("curta"),
    );
  }
});

test("exige um endereço de PostgreSQL, sem repeti-lo no erro", () => {
  assert.equal(loadDatabaseUrl({ DATABASE_URL: "postgresql://localhost/x" }), "postgresql://localhost/x");
  for (const DATABASE_URL of ["", "mysql://senha@x"]) {
    assert.throws(
      () => loadDatabaseUrl({ DATABASE_URL }),
      (error: Error) => error.message.includes("DATABASE_URL") && !error.message.includes("senha"),
    );
  }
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
