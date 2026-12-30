import type { Transaction } from "./bank-data.ts";
import type { CategoryLabel, Directory, Source } from "./directory.ts";
import { CURRENCY, type Summary, summarize } from "./summary.ts";

export type ScreenTransaction = Omit<Transaction, "accountId" | "categoryId"> & {
  /** `null` quando não dá para dizer de onde é. */
  source: Source | null;
  /** `null` em entrada, que não tem categoria. */
  category: CategoryLabel | null;
};

export function screenTransaction(
  { accountId, categoryId, ...transaction }: Transaction,
  directory: Directory,
): ScreenTransaction {
  return {
    ...transaction,
    source: directory.source(accountId),
    category: transaction.direction === "out" ? directory.category(categoryId) : null,
  };
}

/** `foreignCount` são os lançamentos em outra moeda, que ficaram fora das somas. */
export type MonthSummary = Summary & { foreignCount: number };

export function summarizeTransactions(transactions: Transaction[], directory: Directory): MonthSummary {
  const counted = transactions.filter(({ countsInTotals }) => countsInTotals);
  return {
    ...summarize(counted, directory),
    foreignCount: counted.filter(({ currency }) => currency !== CURRENCY).length,
  };
}
