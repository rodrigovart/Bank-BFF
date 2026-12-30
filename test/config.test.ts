import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig, loadDatabaseUrl, loadGuardConfig } from "../src/config.ts";

const BANK_API_KEY = "chave-falsa-da-api-com-32-caracteres";
const required = { BANK_API_KEY, BANK_API_URL: "http://127.0.0.1:3001" };
const secrets = {
  logBodies: false,
  proxyHops: 0,
  bankApi: { url: "http://127.0.0.1:3001", key: BANK_API_KEY, hasGoogleIdentity: false },
  docs: false,
};

test("sem ambiente, atende só a própria máquina", () => {
  assert.deepEqual(loadConfig(required), { host: "127.0.0.1", port: 3000, logLevel: "info", ...secrets });
});

test("usa os valores do ambiente", () => {
  const config = loadConfig({
    ...required,
    HOST: "0.0.0.0",
    PORT: "8080",
    LOG_LEVEL: "warn",
    PROXY_HOPS: "0",
  });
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
  assert.throws(() => loadConfig({ ...required, DOCS: "true", HOST: "0.0.0.0", PROXY_HOPS: "0" }), /DOCS/);
});

test("banco de dados em outra máquina exige o certificado conferido", () => {
  for (const url of [
    "postgresql://localhost/x",
    "postgresql://u:p@127.0.0.1:5432/x",
    "postgresql://[::1]/x",
    "postgresql:///x",
    "postgres://qa-db/x",
    "postgresql://u:p@db.test/x?sslmode=verify-full",
  ])
    assert.equal(loadDatabaseUrl({ DATABASE_URL: url }), url);
  for (const query of ["", "?sslmode=require", "?sslmode=verify-full&sslmode=disable"])
    for (const host of ["db.test", "localhost.db.test", "192.0.2.1", "[2001:db8::1]"])
      assert.throws(
        () => loadDatabaseUrl({ DATABASE_URL: `postgresql://u:senha@${host}/x${query}` }),
        (error: Error) => error.message.includes("verify-full") && !error.message.includes("senha"),
      );
});

test("a quantidade de proxies é um número pequeno, e não combina com a documentação", () => {
  assert.equal(loadConfig({ ...required, PROXY_HOPS: "1" }).proxyHops, 1);
  for (const PROXY_HOPS of ["true", "-1", "1.5", "10"])
    assert.throws(() => loadConfig({ ...required, PROXY_HOPS }), /PROXY_HOPS/);
  assert.throws(() => loadConfig({ ...required, PROXY_HOPS: "1", DOCS: "true" }), /DOCS/);
  assert.throws(() => loadConfig({ ...required, HOST: "0.0.0.0" }), /PROXY_HOPS/);
});

test("a identidade do Google só vai por https", () => {
  const env = { ...required, BANK_API_IDENTITY: "google" };
  assert.equal(loadConfig({ ...env, BANK_API_URL: "https://api.test" }).bankApi.hasGoogleIdentity, true);
  assert.throws(() => loadConfig(env), /BANK_API_IDENTITY/);
  assert.throws(() => loadConfig({ ...required, BANK_API_IDENTITY: "outra" }), /BANK_API_IDENTITY/);
});

test("o guarda de gasto só precisa saber qual serviço fechar", () => {
  const BFF_SERVICE = "projects/p-1/locations/southamerica-east1/services/bank-bff";
  assert.deepEqual(loadGuardConfig({ BFF_SERVICE, PORT: "8080" }), {
    host: "127.0.0.1",
    port: 8080,
    logLevel: "info",
    service: BFF_SERVICE,
  });
  for (const value of ["", "bank-bff", `${BFF_SERVICE}/x`, `${BFF_SERVICE}?x`])
    assert.throws(() => loadGuardConfig({ BFF_SERVICE: value }), /BFF_SERVICE/);
});

test("o endereço do banco não troca de máquina por um parâmetro", () => {
  for (const host of ["localhost", "db.test"])
    assert.throws(
      () => loadDatabaseUrl({ DATABASE_URL: `postgresql://${host}/x?sslmode=verify-full&host=outro.test` }),
      /host/,
    );
});

test("o corpo das chamadas só vai para o log quando pedem", () => {
  for (const LOG_BODIES of ["", "false", "1", "TRUE"])
    assert.equal(loadConfig({ ...required, LOG_BODIES }).logBodies, false);
  assert.equal(loadConfig({ ...required, LOG_BODIES: "true" }).logBodies, true);
});
