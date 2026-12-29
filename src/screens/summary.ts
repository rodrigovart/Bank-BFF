import type { Transaction } from "./bank-data.ts";

export const CURRENCY = "BRL";

export type Summary = {
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  /** Lançamentos em outra moeda, que ficaram fora das somas. */
  foreignCount: number;
};

/** Fatura paga e transferência entre contas próprias não contam: seria somar o mesmo dinheiro duas vezes. */
export function summarize(transactions: Transaction[]): Summary {
  const counted = transactions.filter(({ purpose }) => purpose === "regular");
  const local = counted.filter(({ currency }) => currency === CURRENCY);
  const total = (direction: Transaction["direction"]) =>
    local.reduce((sum, item) => (item.direction === direction ? sum + item.amountCents : sum), 0);
  const incomeCents = total("in");
  const expenseCents = total("out");
  return {
    incomeCents,
    expenseCents,
    balanceCents: incomeCents - expenseCents,
    foreignCount: counted.length - local.length,
  };
}
