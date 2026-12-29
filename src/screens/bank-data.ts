/** O que as telas pedem. Dinheiro em centavos, dia em `AAAA-MM-DD`, mês em `AAAA-MM`. */
export type BankState = "connected" | "updating" | "outdated" | "needs_reconnection";

export type Account = { id: string; name: string; currency: string } & (
  | { kind: "checking" | "savings"; balanceCents: number }
  | { kind: "credit_card"; limitCents: number | null; usedLimitCents: number | null }
);

export type Bank = {
  bank: string;
  state: BankState;
  lastUpdatedAt: string | null;
  /** `isRemoved` é a conta que deixou de vir do banco: o histórico vale, o saldo não. */
  accounts: (Account & { isRemoved: boolean })[];
};

export type Transaction = {
  id: string;
  accountId: string;
  day: string;
  description: string;
  amountCents: number;
  currency: string;
  direction: "in" | "out";
  status: "posted" | "pending";
  purpose: "regular" | "card_bill" | "own_transfer";
  installment: { number: number; total: number } | null;
};

export type Bill = { dueDay: string; totalCents: number; currency: string };

export interface BankData {
  banks(): Promise<Bank[]>;
  /** Do mais novo ao mais antigo, com as duas pontas do período incluídas. */
  transactions(from: string, to: string): Promise<Transaction[]>;
  bills(cardId: string): Promise<Bill[]>;
}

/** A mensagem vai para o log: não leva dado do usuário nem endereço. */
export class BankDataError extends Error {}
