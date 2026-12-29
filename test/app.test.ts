import assert from "node:assert/strict";
import { test } from "node:test";
import { BankDataError } from "../src/screens/bank-data.ts";
import { fakeData, TOKEN, testApp } from "./support/app.ts";

test("GET /health responde que está de pé", async () => {
  const response = await testApp().inject("/health");
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "ok" });
});

test("erro interno não revela o detalhe", async () => {
  const app = testApp();
  app.get("/falha", async () => {
    throw new Error("senha do banco: 1234");
  });

  const response = await app.inject("/falha");
  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.json(), { error: "Erro interno." });
});

test("erro de quem chamou mantém o status", async () => {
  const app = testApp();
  app.post("/eco", async (request) => request.body);

  const response = await app.inject({
    method: "POST",
    url: "/eco",
    headers: { "content-type": "application/json" },
    payload: "{",
  });
  assert.equal(response.statusCode, 400);
});

const headers = { authorization: `Bearer ${TOKEN}` };

for (const url of ["/v1/home", "/v1/statement?month=2026-01"]) {
  test(`${url} exige um aparelho pareado`, async () => {
    for (const authorization of ["", TOKEN, "Bearer errada", `Bearer ${"x".repeat(43)}`, `Basic ${TOKEN}`]) {
      const response = await testApp().inject({ url, headers: { authorization } });
      assert.equal(response.statusCode, 401);
    }
    assert.equal((await testApp().inject(url)).statusCode, 401);
    assert.equal((await testApp().inject({ url, headers })).statusCode, 200);
  });

  test(`${url} sem a Bank-API responde 503, sem o motivo`, async () => {
    const fail = async () => {
      throw new BankDataError("A Bank-API respondeu 401.");
    };
    const response = await testApp({ banks: fail, transactions: fail, bills: fail }).inject({ url, headers });
    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.json(), { error: "Não foi possível carregar seus dados agora." });
  });
}

test("a resposta leva todos os campos do contrato", async () => {
  const home = (await testApp().inject({ url: "/v1/home", headers })).json();
  assert.deepEqual(home, {
    month: "2026-01",
    summary: { incomeCents: 0, expenseCents: 1000, balanceCents: -1000, foreignCount: 0 },
    accountsTotalCents: 5000,
    banks: [
      {
        id: "banco-x",
        name: "banco-x",
        state: "connected",
        lastUpdatedAt: null,
        accounts: [{ id: "c", name: "Conta", currency: "BRL", balanceCents: 5000 }],
        cards: [
          {
            id: "k",
            name: "Cartão",
            currency: "BRL",
            limitCents: 9000,
            usedLimitCents: null,
            nextBill: { dueDay: "2026-02-05", totalCents: 1000, currency: "BRL" },
          },
        ],
      },
    ],
    missing: [],
  });

  const statement = (await testApp().inject({ url: "/v1/statement?month=2026-01", headers })).json();
  const { accountId: _, day, ...transaction } = (await fakeData.transactions("", ""))[0] ?? assert.fail();
  assert.deepEqual(statement, {
    month: "2026-01",
    summary: home.summary,
    days: [{ day, transactions: [{ ...transaction, source: { bankName: "banco-x", isCard: true } }] }],
    missing: [],
  });
});

for (const query of ["", "?month=2026-13", "?month=2026-1", "?month=1999-01"]) {
  test(`recusa /v1/statement${query}`, async () => {
    assert.equal((await testApp().inject({ url: `/v1/statement${query}`, headers })).statusCode, 400);
  });
}
