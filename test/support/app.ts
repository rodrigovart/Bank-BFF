import { buildApp } from "../../src/app.ts";
import type { BankData } from "../../src/screens/bank-data.ts";

export const APP_KEY = "chave-falsa-do-app-com-32-caracteres";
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
    },
  ],
  bills: async () => [{ dueDay: "2026-02-05", totalCents: 1000, currency: "BRL" }],
};

export const testApp = (data: BankData = fakeData, docs = false) =>
  buildApp({ logLevel: "silent", appKey: APP_KEY, docs, data, now: () => NOW });
