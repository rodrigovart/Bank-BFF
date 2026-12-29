import assert from "node:assert/strict";
import { test } from "node:test";
import { type Bank, type BankData, BankDataError, type Transaction } from "../../src/screens/bank-data.ts";
import { buildHome } from "../../src/screens/home.ts";
import { dayIn, daysOf } from "../../src/screens/month.ts";
import { buildStatement } from "../../src/screens/statement.ts";
import { summarize } from "../../src/screens/summary.ts";
import { fakeData, NOW } from "../support/app.ts";

const [base] = await fakeData.transactions("", "");
const item = (fields: Partial<Transaction>): Transaction => ({ ...(base ?? assert.fail()), ...fields });
const failing = (part: keyof BankData): BankData => ({
  ...fakeData,
  [part]: async () => {
    throw new BankDataError("fora do ar");
  },
});

test("fatura paga, transferência própria e outra moeda ficam fora das somas", () => {
  const summary = summarize([
    item({ amountCents: 300 }),
    item({ amountCents: 50, status: "pending" }),
    item({ amountCents: 1000, direction: "in" }),
    item({ amountCents: 9999, purpose: "card_bill" }),
    item({ amountCents: 9999, purpose: "own_transfer", direction: "in" }),
    item({ amountCents: 9999, currency: "USD" }),
  ]);
  assert.deepEqual(summary, { incomeCents: 1000, expenseCents: 350, balanceCents: 650, foreignCount: 1 });
});

test("o mês é o de Brasília, e termina no dia certo", () => {
  assert.equal(dayIn(new Date("2026-02-01T02:59:00Z")), "2026-01-31");
  assert.deepEqual(daysOf("2028-02"), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(daysOf("2026-12"), { from: "2026-12-01", to: "2026-12-31" });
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
  const { screen } = await buildStatement({ ...fakeData, transactions: async () => transactions }, "2026-01");
  assert.deepEqual(
    screen?.days.map(({ day, transactions: items }) => [day, items.map(({ id }) => id)]),
    [
      ["2026-01-11", ["3"]],
      ["2026-01-10", ["2", "1"]],
    ],
  );
});

test("sem os bancos, o Extrato só não diz de onde é cada lançamento", async () => {
  const { screen } = await buildStatement(failing("banks"), "2026-01");
  assert.deepEqual(screen?.missing, ["banks"]);
  assert.equal(screen?.days[0]?.transactions[0]?.source, null);
  assert.equal((await buildStatement(failing("transactions"), "2026-01")).screen, null);
});
