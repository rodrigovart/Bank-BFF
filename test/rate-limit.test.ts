import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app.ts";
import { MAX_CALLS, MAX_ORIGINS } from "../src/routes/rate-limit.ts";
import { fakeChanges, fakeData, fakeDevices, NOW, TOKEN } from "./support/app.ts";

const WRONG = { authorization: `Bearer ${"x".repeat(43)}` };
const RIGHT = { authorization: `Bearer ${TOKEN}` };

function setup(proxyHops = 1) {
  let now = NOW;
  let lookups = 0;
  const authenticate = async (token: string) => {
    lookups++;
    return token === TOKEN;
  };
  const devices = { ...fakeDevices, authenticate };
  const app = buildApp({
    logLevel: "silent",
    logBodies: false,
    docs: false,
    proxyHops,
    data: fakeData,
    changes: fakeChanges,
    devices,
    now: () => now,
  });
  return {
    call: (from: string, headers: Record<string, string> = WRONG, url = "/v1/home") =>
      app.inject({ url, headers: { ...headers, "x-forwarded-for": from } }),
    lookups: () => lookups,
    wait: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
  };
}

async function burst(call: () => Promise<{ statusCode: number }>, times = MAX_CALLS) {
  const statuses = new Set<number>();
  for (let index = 0; index < times; index++) statuses.add((await call()).statusCode);
  return [...statuses];
}

test("uma rajada de chaves erradas recebe 429 sem chegar ao banco, e o dono continua atendido", async () => {
  const { call, lookups } = setup();
  assert.deepEqual(await burst(() => call("192.0.2.1")), [401]);

  const refused = await call("192.0.2.1");
  assert.equal(refused.statusCode, 429);
  assert.equal(refused.headers["retry-after"], "60");
  assert.equal(lookups(), MAX_CALLS);
  assert.equal((await call("192.0.2.2", RIGHT)).statusCode, 200);
});

test("o limite recomeça no minuto seguinte", async () => {
  const { call, wait } = setup();
  await burst(() => call("192.0.2.1"));
  wait(59_999);
  assert.equal((await call("192.0.2.1")).statusCode, 429);
  wait(1);
  assert.equal((await call("192.0.2.1")).statusCode, 401);
});

test("inventar o cabeçalho não troca a origem", async () => {
  const { call } = setup();
  let index = 0;
  await burst(() => call(`198.51.100.${index++ % 250}, 192.0.2.1`));
  assert.equal((await call("203.0.113.9, 192.0.2.1")).statusCode, 429);
});

test("sem proxy, o cabeçalho não vale nada", async () => {
  const { call } = setup(0);
  let index = 0;
  await burst(() => call(`198.51.100.${index++ % 250}`));
  assert.equal((await call("203.0.113.9")).statusCode, 429);
});

test("os endereços IPv6 de uma mesma rede são uma origem só", async () => {
  const { call } = setup();
  let index = 0;
  await burst(() => call(`2001:db8:0:1:${(index++).toString(16)}::1`));
  assert.equal((await call("2001:db8::1:ffff:0:0:1")).statusCode, 429);
  assert.equal((await call("2001:db8:0:2::1")).statusCode, 401);
});

test("vale para o pareamento e para rota que não existe, mas não para /health", async () => {
  const { call } = setup();
  await burst(() => call("192.0.2.1", {}, "/nada"));
  assert.equal((await call("192.0.2.1", {}, "/nada")).statusCode, 429);
  assert.equal((await call("192.0.2.1", {}, "/v1/devices")).statusCode, 429);
  assert.equal((await call("192.0.2.1", {}, "/health")).statusCode, 200);
});

test("muitas origens não enchem a memória nem impedem uma nova", async () => {
  const { call } = setup();
  const address = (index: number) => `10.${index >> 16}.${(index >> 8) & 255}.${index & 255}`;
  await burst(() => call("192.0.2.1"));
  for (let index = 0; index < MAX_ORIGINS; index++) await call(address(index), {}, "/nada");
  // A mais antiga saiu da lista para dar lugar.
  assert.equal((await call("192.0.2.1")).statusCode, 401);
  assert.equal((await call("192.0.2.2", RIGHT)).statusCode, 200);
});
