import assert from "node:assert/strict";
import { test } from "node:test";
import { buildGuard } from "../../src/spending/guard.ts";

function setup(close: () => Promise<boolean> = async () => true) {
  let closed = 0;
  const app = buildGuard("silent", {
    close: () => {
      closed++;
      return close();
    },
  });
  const notify = (notice: unknown) => {
    const data = Buffer.from(typeof notice === "string" ? notice : JSON.stringify(notice)).toString("base64");
    return app.inject({ method: "POST", url: "/", payload: { message: { data }, subscription: "s" } });
  };
  return { app, notify, closed: () => closed };
}

test("abaixo do orçamento, não faz nada", async () => {
  const { notify, closed } = setup();
  const response = await notify({ costAmount: 19.99, budgetAmount: 20, currencyCode: "BRL" });
  assert.equal(response.statusCode, 204);
  assert.equal(closed(), 0);
});

test("ao chegar no orçamento, fecha o acesso", async () => {
  for (const costAmount of [20, 35.5]) {
    const { notify, closed } = setup();
    assert.equal((await notify({ costAmount, budgetAmount: 20 })).statusCode, 204);
    assert.equal(closed(), 1);
  }
});

test("se não conseguiu fechar, responde erro para o aviso ser entregue de novo", async () => {
  const { notify } = setup(async () => {
    throw new Error("detalhe interno");
  });
  const response = await notify({ costAmount: 20, budgetAmount: 20 });
  assert.equal(response.statusCode, 500);
  assert.doesNotMatch(response.body, /detalhe/);
});

test("aviso que não dá para entender é recusado, e não ignorado", async () => {
  const { app, notify, closed } = setup();
  for (const notice of [
    "texto",
    "null",
    {},
    { costAmount: "20", budgetAmount: 20 },
    { costAmount: 20 },
    { costAmount: 1, budgetAmount: 0 },
  ])
    assert.equal((await notify(notice)).statusCode, 400, JSON.stringify(notice));
  assert.equal((await app.inject({ method: "POST", url: "/", payload: {} })).statusCode, 400);
  assert.equal(closed(), 0);
});
