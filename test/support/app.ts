import { buildApp } from "../../src/app.ts";
import type { Devices } from "../../src/devices/devices.ts";
import type { BankChanges, BankData } from "../../src/screens/bank-data.ts";

export const CODE = "ABCD2345EFGH";
export const TOKEN = "chave-falsa-de-aparelho-com-43-caracteres-x";
export const NOW = new Date("2026-01-15T12:00:00Z");

export const fakeData: BankData = {
  banks: async () => [
    {
      bank: "banco-x",
      state: "connected",
      lastUpdatedAt: null,
      accounts: [
        { id: "c", kind: "checking", name: "Conta", currency: "BRL", balanceCents: 5000, isRemoved: false },
        {
          id: "k",
          kind: "credit_card",
          name: "Cartão",
          currency: "BRL",
          limitCents: 9000,
          usedLimitCents: null,
          isRemoved: false,
        },
      ],
    },
  ],
  transactions: async () => [
    {
      id: "t",
      accountId: "k",
      day: "2026-01-10",
      description: "Loja X",
      amountCents: 1000,
      currency: "BRL",
      direction: "out",
      status: "posted",
      purpose: "regular",
      installment: { number: 1, total: 2 },
      billMonth: "2026-02",
      categoryId: "groceries",
      countsInTotals: true,
      recurringBillId: null,
      isManual: false,
    },
  ],
  bills: async () => [{ dueDay: "2026-02-05", totalCents: 1000, currency: "BRL" }],
  months: async () => ["2025-11"],
  search: async () => ({ transactions: await fakeData.transactions("", ""), hasMore: true }),
  transaction: async (id) => {
    const [transaction] = await fakeData.transactions("", "");
    return transaction ? { transaction: { ...transaction, id }, placeCategoryId: "rent" } : null;
  },
  totals: async () => [
    {
      month: "2026-01",
      direction: "out",
      currency: "BRL",
      categoryId: "groceries",
      accountId: "k",
      amountCents: 1000,
    },
  ],
  categories: async () => [
    { id: "groceries", name: "Mercado", symbol: "groceries", monthlyLimitCents: 5000, transactionCount: 1 },
    { id: "rent", name: "Aluguel", symbol: "housing", monthlyLimitCents: null, transactionCount: 0 },
  ],
  placeRules: async () => [{ place: "loja x", categoryId: "groceries" }],
  recurringBills: async () => [
    {
      id: "b",
      name: "Aluguel",
      amountCents: 180000,
      amountVaries: false,
      dayOfMonth: 31,
      categoryId: "rent",
      accountId: null,
      currency: "BRL",
      payment: null,
    },
  ],
  billSuggestion: async () => null,
};

const nothing = async () => {};
export const fakeChanges: BankChanges = {
  addCategory: nothing,
  updateCategory: nothing,
  deleteCategory: nothing,
  addTransaction: nothing,
  updateTransaction: nothing,
  deleteTransaction: nothing,
  addRecurringBill: nothing,
  updateRecurringBill: nothing,
  deleteRecurringBill: nothing,
  setPaid: nothing,
  dismissSuggestion: nothing,
};

export const fakeDevices: Devices = {
  openPairing: async () => CODE,
  openPairingFrom: async (token) => (token === TOKEN ? CODE : null),
  pair: async (code) => (code === CODE ? TOKEN : null),
  authenticate: async (token) => token === TOKEN,
  list: async () => [],
  remove: async () => false,
};

export const testApp = (
  data: BankData = fakeData,
  docs = false,
  devices: Devices = fakeDevices,
  changes: BankChanges = fakeChanges,
) =>
  buildApp({
    logLevel: "silent",
    logBodies: false,
    docs,
    proxyHops: 0,
    data,
    changes,
    devices,
    now: () => NOW,
  });

/** O servidor com o log ligado, e as linhas que ele escreveu. */
export function loggedApp(logBodies: boolean, data: BankData = fakeData) {
  const lines: string[] = [];
  const app = buildApp({
    logLevel: "info",
    logBodies,
    logStream: { write: (line) => lines.push(line) },
    docs: false,
    proxyHops: 0,
    data,
    changes: fakeChanges,
    devices: fakeDevices,
    now: () => NOW,
  });
  return { app, lines };
}
