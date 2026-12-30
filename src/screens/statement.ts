import type { BankData } from "./bank-data.ts";
import { Directory } from "./directory.ts";
import { daysOf } from "./month.ts";
import { type Part, Parts } from "./parts.ts";
import {
  type MonthSummary,
  type ScreenTransaction,
  screenTransaction,
  summarizeTransactions,
} from "./transactions.ts";

export type Statement = {
  month: string;
  summary: MonthSummary;
  /** Do dia mais novo ao mais antigo. */
  days: { day: string; transactions: ScreenTransaction[] }[];
  missing: Part[];
};

/** Extrato de um mês. Sem os lançamentos não há tela: `null`. O resto só dá nome ao que aparece. */
export async function buildStatement(
  data: BankData,
  month: string,
): Promise<{ screen: Statement | null; failures: string[] }> {
  const { from, to } = daysOf(month);
  const parts = new Parts();
  const [transactions, banks, categories] = await Promise.all([
    parts.load("transactions", data.transactions(from, to)),
    parts.load("banks", data.banks()),
    parts.load("categories", data.categories()),
  ]);
  if (transactions === null) return { screen: null, failures: parts.failures };

  const directory = new Directory(banks, categories);
  const days = [...Map.groupBy(transactions, ({ day }) => day)].map(([day, items]) => ({
    day,
    transactions: items.map((item) => screenTransaction(item, directory)),
  }));
  const summary = summarizeTransactions(transactions, directory);
  return { screen: { month, summary, days, missing: parts.missing }, failures: parts.failures };
}
