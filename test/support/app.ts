import { buildApp } from "../../src/app.ts";
import type { Devices } from "../../src/devices/devices.ts";
import type { BankData } from "../../src/screens/bank-data.ts";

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
    },
  ],
  bills: async () => [{ dueDay: "2026-02-05", totalCents: 1000, currency: "BRL" }],
};

export const fakeDevices: Devices = {
  openPairing: async () => CODE,
  pair: async (code) => (code === CODE ? TOKEN : null),
  authenticate: async (token) => token === TOKEN,
  list: async () => [],
  remove: async () => false,
};

export const testApp = (data: BankData = fakeData, docs = false, devices: Devices = fakeDevices) =>
  buildApp({ logLevel: "silent", docs, proxyHops: 0, data, devices, now: () => NOW });
