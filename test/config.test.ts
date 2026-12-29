import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config.ts";

test("sem ambiente, atende só a própria máquina", () => {
  assert.deepEqual(loadConfig({}), { host: "127.0.0.1", port: 3000, logLevel: "info" });
});

test("usa os valores do ambiente", () => {
  const config = loadConfig({ HOST: "0.0.0.0", PORT: "8080", LOG_LEVEL: "warn" });
  assert.deepEqual(config, { host: "0.0.0.0", port: 8080, logLevel: "warn" });
});

for (const PORT of ["abc", "-1", "80.5", "65536", "0x10"]) {
  test(`recusa a porta ${PORT}`, () => {
    assert.throws(() => loadConfig({ PORT }), /PORT/);
  });
}

test("recusa um nível de log desconhecido", () => {
  assert.throws(() => loadConfig({ LOG_LEVEL: "tudo" }), /LOG_LEVEL/);
});
