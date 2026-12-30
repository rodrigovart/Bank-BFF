import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Bank,
  type BankData,
  BankDataError,
  type RecurringBill,
  type Total,
  type Transaction,
} from "../../src/screens/bank-data.ts";
import { buildBudget, buildCategoryBudget } from "../../src/screens/budget.ts";
import { Directory } from "../../src/screens/directory.ts";
import { buildBanks, buildHome } from "../../src/screens/home.ts";
import { dayIn, dayOf, daysOf, monthsUntil } from "../../src/screens/month.ts";
import { buildRecurringBills } from "../../src/screens/recurring-bills.ts";
import { buildSearch, buildStatement } from "../../src/screens/statement.ts";
import { summarizeTransactions } from "../../src/screens/transactions.ts";
import { buildYear } from "../../src/screens/year.ts";
import { fakeData, NOW } from "../support/app.ts";

const [base] = await fakeData.transactions("", "");
const item = (fields: Partial<Transaction>): Transaction => ({ ...(base ?? assert.fail()), ...fields });
const failing = (part: keyof BankData): BankData => ({
  ...fakeData,
  [part]: async () => {
    throw new BankDataError("fora do ar");
  },
});

test("o que não conta e outra moeda ficam fora das somas", () => {
  const transactions = [
    item({ amountCents: 300 }),
    item({ amountCents: 50, status: "pending" }),
    item({ amountCents: 1000, direction: "in" }),
    // Quem decide se conta é a API: uma fatura que a pessoa mandou contar conta.
    item({ amountCents: 7, purpose: "card_bill", categoryId: "rent", accountId: null }),
    item({ amountCents: 9999, purpose: "own_transfer", direction: "in", countsInTotals: false }),
    item({ amountCents: 9999, currency: "USD" }),
    item({ amountCents: 0, categoryId: "sumiu" }),
  ];
  const summary = summarizeTransactions(transactions, new Directory(null, null));
  const unnamed = { name: "Sem categoria", symbol: "other" };
  assert.deepEqual(summary, {
    incomeCents: 1000,
    expenseCents: 357,
    balanceCents: 643,
    foreignCount: 1,
    spendingByCategory: [
      { category: { id: "groceries", ...unnamed }, amountCents: 350 },
      { category: { id: "rent", ...unnamed }, amountCents: 7 },
    ],
    spendingBySource: [
      { source: null, amountCents: 350 },
      { source: { id: null, kind: "cash", name: "Dinheiro", bankName: null }, amountCents: 7 },
    ],
  });
});

test("o mês é o de Brasília, e termina no dia certo", () => {
  assert.equal(dayIn(new Date("2026-02-01T02:59:00Z")), "2026-01-31");
  assert.deepEqual(daysOf("2028-02"), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(daysOf("2026-12"), { from: "2026-12-01", to: "2026-12-31" });
  assert.equal(dayOf("2026-02", 31), "2026-02-28");
  assert.equal(dayOf("2026-02", 5), "2026-02-05");
  assert.deepEqual(monthsUntil("2026-02", 3), ["2025-12", "2026-01", "2026-02"]);
});

test("o Início pede só o mês atual", async () => {
  const periods: string[][] = [];
  const data: BankData = {
    ...fakeData,
    transactions: async (...period) => {
      periods.push(period);
      return [];
    },
  };
  await buildHome(data, new Date("2026-02-01T02:00:00Z"));
  assert.deepEqual(periods, [["2026-01-01", "2026-01-31"]]);
});

test("conta que saiu do banco e moeda estrangeira não entram no total", async () => {
  const [bank] = await fakeData.banks();
  const account = { id: "x", kind: "savings" as const, name: "Outra", balanceCents: 700, isRemoved: false };
  const banks: Bank[] = [
    {
      ...(bank ?? assert.fail()),
      accounts: [
        { ...account, currency: "BRL" },
        { ...account, currency: "USD" },
        { ...account, currency: "BRL", isRemoved: true },
      ],
    },
  ];
  const { screen } = await buildHome({ ...fakeData, banks: async () => banks }, NOW);
  assert.equal(screen.accountsTotalCents, 700);
  assert.equal(screen.banks?.[0]?.accounts.length, 2);
});

test("a próxima fatura é a primeira que ainda não venceu, contando hoje", async () => {
  const bills = ["2026-03-05", "2026-01-15", "2026-01-14"].map((dueDay) => ({
    dueDay,
    totalCents: 1,
    currency: "BRL",
  }));
  const { screen } = await buildHome({ ...fakeData, bills: async () => bills }, NOW);
  assert.equal(screen.banks?.[0]?.cards[0]?.nextBill?.dueDay, "2026-01-15");
  const { screen: none } = await buildHome({ ...fakeData, bills: async () => bills.slice(2) }, NOW);
  assert.equal(none.banks?.[0]?.cards[0]?.nextBill, null);
});

for (const part of ["banks", "transactions", "bills"] as const) {
  test(`sem ${part}, o Início mostra o resto e diz o que faltou`, async () => {
    const { screen, failures } = await buildHome(failing(part), NOW);
    assert.deepEqual(screen.missing, [part]);
    assert.deepEqual(failures, [`${part}: fora do ar`]);
    assert.equal(screen.summary === null, part === "transactions");
    assert.equal(screen.banks === null, part === "banks");
    assert.equal(screen.accountsTotalCents === null, part === "banks");
  });
}

test("defeito nosso não passa por falha da API", async () => {
  const data: BankData = { ...fakeData, banks: async () => Promise.reject(new TypeError("defeito")) };
  await assert.rejects(buildHome(data, NOW), TypeError);
});

test("o Extrato agrupa por dia, na ordem recebida", async () => {
  const transactions = [
    item({ id: "3", day: "2026-01-11" }),
    item({ id: "2", day: "2026-01-10" }),
    item({ id: "1", day: "2026-01-10" }),
  ];
  const { screen } = await buildStatement(
    { ...fakeData, transactions: async () => transactions },
    "2026-01",
    NOW,
  );
  assert.deepEqual(
    screen?.days.map(({ day, transactions: items }) => [day, items.map(({ id }) => id)]),
    [
      ["2026-01-11", ["3"]],
      ["2026-01-10", ["2", "1"]],
    ],
  );
});

test("sem os bancos, o Extrato só não diz de onde é cada lançamento", async () => {
  const { screen } = await buildStatement(failing("banks"), "2026-01", NOW);
  assert.deepEqual(screen?.missing, ["banks"]);
  assert.equal(screen?.days[0]?.transactions[0]?.source, null);
  assert.equal((await buildStatement(failing("transactions"), "2026-01", NOW)).screen, null);
});

test("duas contas do mesmo banco levam o nome delas, e a que saiu não pode ser escolhida", () => {
  const account = { kind: "checking" as const, currency: "BRL", balanceCents: 0, isRemoved: false };
  const bank = { bank: "nubank", state: "connected" as const, lastUpdatedAt: null };
  const directory = new Directory(
    [
      { ...bank, accounts: [{ ...account, id: "1", name: "Conta" }] },
      {
        ...bank,
        bank: "itau",
        accounts: [
          { ...account, id: "2", name: "Conta" },
          { ...account, id: "3", name: "Poupança", kind: "savings", isRemoved: true },
        ],
      },
    ],
    null,
  );
  assert.deepEqual(
    ["1", "2", "3"].map((id) => directory.source(id)?.name),
    ["Nubank", "Itaú · Conta", "Itaú · Poupança"],
  );
  assert.equal(directory.source("sumiu"), null);
  assert.deepEqual(
    directory.openSources.map(({ id }) => id),
    [null, "1", "2"],
  );
});

const [rent = assert.fail()] = await fakeData.recurringBills("");
const bill = (fields: Partial<RecurringBill>): RecurringBill => ({ ...rent, ...fields });
const payment = { transactionId: "t", day: "2026-01-05", amountCents: 18700, currency: "BRL" };

test("as contas fixas separam o que falta do que foi pago, e a paga vale o que custou", async () => {
  const bills = [
    bill({ id: "luz", amountCents: 15000, dayOfMonth: 5, payment }),
    bill({ id: "agua", amountCents: 8000, dayOfMonth: 14 }),
    bill({ id: "dolar", amountCents: 999, dayOfMonth: 15, currency: "USD" }),
    bill({ id: "aluguel", amountCents: 180000, dayOfMonth: 31 }),
  ];
  const data = { ...fakeData, recurringBills: async () => bills };
  const { screen } = await buildRecurringBills(data, new Date("2026-01-15T12:00:00Z"));
  assert.deepEqual(
    screen?.pending.map(({ id, daysUntilDue }) => [id, daysUntilDue]),
    [
      ["agua", -1],
      ["dolar", 0],
      ["aluguel", 16],
    ],
  );
  assert.deepEqual(
    screen?.paid.map(({ id }) => id),
    ["luz"],
  );
  assert.equal(screen?.pendingTotalCents, 188000);
  assert.equal(screen?.totalCents, 206700);

  const partial = await buildRecurringBills(failing("billSuggestion"), NOW);
  assert.deepEqual(partial.screen?.missing, ["suggestion"]);
  assert.equal((await buildRecurringBills(failing("recurringBills"), NOW)).screen, null);
});

test("o orçamento separa as contas a pagar e reparte o que sobra pelos dias", async () => {
  const limits: Record<string, number | null> = {
    casa: 180000,
    mercado: 90000,
    lazer: 20000,
    roupa: 10000,
    luz: 30000,
    pet: null,
    vazia: null,
  };
  const categories = Object.entries(limits).map(([id, monthlyLimitCents]) => ({
    id,
    name: id,
    symbol: "x",
    monthlyLimitCents,
    transactionCount: 0,
  }));
  const transactions = [
    // O aluguel usa o limite inteiro e não é um alerta.
    item({ categoryId: "casa", amountCents: 180000, recurringBillId: "b" }),
    item({ categoryId: "mercado", amountCents: 67500 }),
    item({ categoryId: "lazer", amountCents: 20001 }),
    item({ categoryId: "pet", amountCents: 100 }),
    item({ categoryId: "roupa", amountCents: 999, countsInTotals: false }),
    item({ categoryId: "roupa", amountCents: 999, direction: "in" }),
    item({ categoryId: "roupa", amountCents: 999, currency: "USD" }),
  ];
  const recurringBills = async () => [
    bill({ id: "luz", categoryId: "luz", amountCents: 15000 }),
    bill({ id: "casa", categoryId: "casa", payment }),
  ];
  const data: BankData = {
    ...fakeData,
    categories: async () => categories,
    transactions: async () => transactions,
    recurringBills,
  };
  const { screen } = await buildBudget(data, NOW);
  assert.ok(screen);
  const ids = (lines: { category: { id: string } }[]) => lines.map(({ category }) => category.id);
  assert.deepEqual(ids(screen.nearLimit), ["lazer", "mercado"]);
  assert.deepEqual(ids(screen.onTrack), ["casa"]);
  assert.deepEqual(ids(screen.withoutLimit), ["pet"]);
  assert.deepEqual(ids(screen.unused), ["roupa", "luz"]);
  assert.deepEqual(
    [screen.limitCents, screen.spentCents, screen.pendingCents, screen.freeCents],
    [330000, 267501, 15000, 47499],
  );
  // De 15 a 31 são 17 dias. Arredonda para baixo.
  assert.equal(screen.freePerDayCents, 2794);

  const last = await buildBudget(data, new Date("2026-02-01T02:00:00Z"));
  assert.equal(last.screen?.freePerDayCents, 47499, "No último dia, sobra tudo para hoje");
  const over = await buildBudget({ ...data, categories: async () => categories.slice(2, 3) }, NOW);
  assert.equal(over.screen?.freeCents, -1);
  assert.equal(over.screen?.freePerDayCents, null);

  const withoutBills = await buildBudget(
    { ...data, recurringBills: failing("recurringBills").recurringBills },
    NOW,
  );
  assert.deepEqual(withoutBills.screen?.missing, ["recurringBills"]);
  assert.equal((await buildBudget(failing("categories"), NOW)).screen, null);

  const market = await buildCategoryBudget(data, "luz", NOW);
  assert.deepEqual([market?.transactions.length, market?.pendingBills.length], [0, 1]);
  assert.equal(await buildCategoryBudget(data, "sumiu", NOW), null);
});

test("o ano compara só os meses fechados, desde o primeiro com lançamento", async () => {
  const total = (
    month: string,
    categoryId: string,
    amountCents: number,
    direction: "in" | "out" = "out",
  ) => ({
    month,
    direction,
    currency: "BRL",
    categoryId,
    accountId: "k",
    amountCents,
  });
  const totals: (Total & { month: string })[] = [
    total("2025-10", "groceries", 100),
    total("2025-12", "groceries", 201),
    total("2025-12", "rent", 1000),
    total("2025-12", "other", 5000, "in"),
    total("2026-01", "groceries", 9000),
  ];
  const periods: string[][] = [];
  const data: BankData = {
    ...fakeData,
    totals: async (...period) => {
      periods.push(period);
      return totals;
    },
  };
  const { screen } = await buildYear(data, NOW);
  assert.deepEqual(periods, [["2025-02", "2026-01"]]);
  assert.deepEqual([screen?.months.length, screen?.months.at(-1)?.month], [12, "2026-01"]);
  assert.deepEqual(screen?.closed, {
    count: 3,
    incomeCents: 5000,
    expenseCents: 1301,
    balanceCents: 3699,
    averageBalanceCents: 1233,
    averageExpenseCents: 434,
  });
  assert.deepEqual(
    screen?.categories.map(({ category, averageExpenseCents }) => [category.id, averageExpenseCents]),
    [
      ["groceries", 100],
      ["rent", 333],
    ],
  );
  assert.equal((await buildYear(failing("totals"), NOW)).screen, null);
});

test("o Extrato oferece os meses com lançamento e o atual", async () => {
  const months = async () => ["2026-03", "2026-01", "2025-11"];
  const { screen } = await buildStatement({ ...fakeData, months }, "2025-11", NOW);
  assert.deepEqual(screen?.months, ["2026-03", "2026-01", "2025-11"]);
  const partial = await buildStatement(failing("months"), "2025-11", NOW);
  assert.deepEqual([partial.screen?.months, partial.screen?.missing], [["2026-01"], ["months"]]);
});

test("os bancos mostram as contas e os cartões, e sem eles não há tela", async () => {
  const { screen } = await buildBanks(fakeData, NOW);
  const home = await buildHome(fakeData, NOW);
  assert.deepEqual(screen?.banks, home.screen.banks);
  assert.equal(screen?.accountsTotalCents, home.screen.accountsTotalCents);
  assert.deepEqual((await buildBanks(failing("bills"), NOW)).screen?.missing, ["bills"]);
  assert.equal((await buildBanks(failing("banks"), NOW)).screen, null);
});

test("a busca aparece sem os bancos ou as categorias, mas não sem os lançamentos", async () => {
  const { screen } = await buildSearch(failing("banks"), "loja");
  assert.deepEqual(screen?.missing, ["banks"]);
  assert.equal(screen?.days[0]?.transactions[0]?.source, null);
  assert.deepEqual((await buildSearch(failing("categories"), "loja")).screen?.missing, ["categories"]);
  assert.equal((await buildSearch(failing("search"), "loja")).screen, null);
});
