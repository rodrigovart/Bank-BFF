import assert from "node:assert/strict";
import { test } from "node:test";
import { type BankData, BankDataError } from "../src/screens/bank-data.ts";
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

const ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const SCREENS = [
  "/v1/home",
  "/v1/banks",
  "/v1/statement?month=2026-01",
  "/v1/year",
  "/v1/budget",
  "/v1/budget/categories/groceries",
  "/v1/recurring-bills",
  "/v1/categories",
  "/v1/entry-options",
  `/v1/transactions/${ID}`,
];
const broken = Object.fromEntries(
  Object.keys(fakeData).map((part) => [
    part,
    async () => {
      throw new BankDataError("A Bank-API respondeu 401.");
    },
  ]),
) as unknown as BankData; // O TypeScript não sabe que as chaves são as mesmas.

for (const url of SCREENS) {
  test(`${url} exige um aparelho pareado`, async () => {
    for (const authorization of ["", TOKEN, "Bearer errada", `Bearer ${"x".repeat(43)}`, `Basic ${TOKEN}`]) {
      const response = await testApp().inject({ url, headers: { authorization } });
      assert.equal(response.statusCode, 401);
    }
    assert.equal((await testApp().inject(url)).statusCode, 401);
    const response = await testApp().inject({ url, headers });
    assert.equal(response.statusCode, 200);
    // Sem isto, o iPhone guarda a resposta em disco.
    assert.equal(response.headers["cache-control"], "no-store");
  });

  test(`${url} sem a Bank-API responde 503, sem o motivo`, async () => {
    const response = await testApp(broken).inject({ url, headers });
    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.json(), { error: "Não foi possível carregar seus dados agora." });
  });
}

test("a resposta leva todos os campos do contrato", async () => {
  const home = (await testApp().inject({ url: "/v1/home", headers })).json();
  const category = { id: "groceries", name: "Mercado", symbol: "groceries" };
  const source = { id: "k", kind: "card", name: "Cartão banco-x", bankName: "banco-x" };
  const sums = {
    incomeCents: 0,
    expenseCents: 1000,
    balanceCents: -1000,
    spendingByCategory: [{ category, amountCents: 1000 }],
    spendingBySource: [{ source, amountCents: 1000 }],
  };
  assert.deepEqual(home, {
    month: "2026-01",
    summary: { ...sums, foreignCount: 0 },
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
  const {
    accountId: _,
    categoryId: __,
    ...transaction
  } = (await fakeData.transactions("", ""))[0] ?? assert.fail();
  assert.deepEqual(statement, {
    month: "2026-01",
    months: ["2026-01", "2025-11"],
    summary: home.summary,
    days: [{ day: transaction.day, transactions: [{ ...transaction, source, category }] }],
    missing: [],
  });

  const get = async (url: string) => (await testApp().inject({ url, headers })).json();
  const search = { method: "POST", url: "/v1/statement/search", payload: { text: "loja" } } as const;
  assert.equal((await testApp().inject(search)).statusCode, 401);
  assert.equal((await testApp(broken).inject({ ...search, headers })).statusCode, 503);
  const found = (await testApp().inject({ ...search, headers })).json();
  assert.deepEqual([found.hasMore, found.missing], [true, []]);
  assert.deepEqual(found.days, [
    { day: transaction.day, transactions: [{ ...transaction, source, category }] },
  ]);
  const rent = { id: "rent", name: "Aluguel", symbol: "housing" };
  const cash = { id: null, kind: "cash", name: "Dinheiro", bankName: null };
  assert.deepEqual(await get(`/v1/transactions/${ID}`), {
    transaction: { ...transaction, id: ID, source, category },
    categories: [category, rent],
    placeCategoryId: "rent",
  });
  assert.deepEqual(await get("/v1/entry-options"), {
    categories: [category, rent],
    sources: [cash, { id: "c", kind: "account", name: "banco-x", bankName: "banco-x" }, source],
    placeRules: [{ place: "loja x", categoryId: "groceries" }],
  });
  assert.deepEqual(await get("/v1/categories"), { categories: await fakeData.categories() });
  const bill = {
    id: "b",
    name: "Aluguel",
    amountCents: 180000,
    amountVaries: false,
    dayOfMonth: 31,
    currency: "BRL",
    category: rent,
    source: cash,
    dueDay: "2026-01-31",
    daysUntilDue: 16,
    payment: null,
  };
  assert.deepEqual(await get("/v1/recurring-bills"), {
    month: "2026-01",
    pending: [bill],
    paid: [],
    pendingTotalCents: 180000,
    totalCents: 180000,
    suggestion: null,
    missing: [],
  });
  const line = { category, limitCents: 5000, spentCents: 1000, pendingCents: 0 };
  assert.deepEqual(await get("/v1/budget"), {
    month: "2026-01",
    lastDay: "2026-01-31",
    limitCents: 5000,
    spentCents: 1000,
    pendingCents: 0,
    freeCents: 4000,
    freePerDayCents: 235,
    nearLimit: [],
    onTrack: [line],
    withoutLimit: [{ category: rent, limitCents: null, spentCents: 0, pendingCents: 180000 }],
    unused: [],
    missing: [],
  });
  assert.deepEqual(await get("/v1/budget/categories/groceries"), {
    line,
    transactions: [{ ...transaction, source, category }],
    pendingBills: [],
  });
  assert.deepEqual((await get("/v1/budget/categories/rent")).pendingBills, [bill]);
  const year = await get("/v1/year");
  assert.equal(year.months.length, 12);
  assert.deepEqual(year.months.at(-1), { month: "2026-01", ...sums });
  assert.deepEqual(
    [year.closed, year.categories, year.missing],
    [null, [{ category, averageExpenseCents: null }], []],
  );
});

for (const query of ["", "?month=2026-13", "?month=2026-1", "?month=1999-01"]) {
  test(`recusa /v1/statement${query}`, async () => {
    assert.equal((await testApp().inject({ url: `/v1/statement${query}`, headers })).statusCode, 400);
  });
}

test("o que não existe mais é 404, e identificador estranho é 400", async () => {
  const app = testApp({ ...fakeData, transaction: async () => null });
  const status = async (url: string) => (await app.inject({ url, headers })).statusCode;
  assert.equal(await status(`/v1/transactions/${ID}`), 404);
  assert.equal(await status("/v1/budget/categories/sumiu"), 404);
  assert.equal(await status(`/v1/transactions/urn:uuid:${ID}`), 400);
  assert.equal(await status("/v1/budget/categories/a'b"), 400);
  for (const text of [" ", "a\u0000", "x".repeat(101)]) {
    const search = { method: "POST", url: "/v1/statement/search", payload: { text }, headers } as const;
    assert.equal((await app.inject(search)).statusCode, 400);
  }
});
