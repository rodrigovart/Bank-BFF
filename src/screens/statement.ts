import type { BankData, Transaction } from "./bank-data.ts";
import { Directory } from "./directory.ts";
import { dayIn, daysOf } from "./month.ts";
import { type Part, Parts } from "./parts.ts";
import {
  type MonthSummary,
  type ScreenTransaction,
  screenTransaction,
  summarizeTransactions,
} from "./transactions.ts";

export type Statement = {
  month: string;
  /** Os que dá para escolher, do mais novo ao mais antigo. Tem sempre o atual. */
  months: string[];
  summary: MonthSummary;
  /** Do dia mais novo ao mais antigo. */
  days: { day: string; transactions: ScreenTransaction[] }[];
  missing: Part[];
};

/** Extrato de um mês. Sem os lançamentos não há tela: `null`. O resto só dá nome ao que aparece. */
export async function buildStatement(
  data: BankData,
  month: string,
  now: Date,
): Promise<{ screen: Statement | null; failures: string[] }> {
  const { from, to } = daysOf(month);
  const parts = new Parts();
  const [transactions, banks, categories, months] = await Promise.all([
    parts.load("transactions", data.transactions(from, to)),
    parts.load("banks", data.banks()),
    parts.load("categories", data.categories()),
    parts.load("months", data.months()),
  ]);
  if (transactions === null) return { screen: null, failures: parts.failures };

  const directory = new Directory(banks, categories);
  const summary = summarizeTransactions(transactions, directory);
  return {
    screen: {
      month,
      months: [...new Set([dayIn(now).slice(0, 7), ...(months ?? [])])].sort().reverse(),
      summary,
      days: byDay(transactions, directory),
      missing: parts.missing,
    },
    failures: parts.failures,
  };
}

/** Quantos lançamentos a busca mostra. Quem procura um deles refina o texto. */
const SEARCH_LIMIT = 200;

export type SearchResult = Pick<Statement, "days" | "missing"> & { hasMore: boolean };

/** Procura em todos os meses. */
export async function buildSearch(
  data: BankData,
  text: string,
): Promise<{ screen: SearchResult | null; failures: string[] }> {
  const parts = new Parts();
  const [found, banks, categories] = await Promise.all([
    parts.load("transactions", data.search(text, SEARCH_LIMIT)),
    parts.load("banks", data.banks()),
    parts.load("categories", data.categories()),
  ]);
  if (found === null) return { screen: null, failures: parts.failures };
  const days = byDay(found.transactions, new Directory(banks, categories));
  return { screen: { days, hasMore: found.hasMore, missing: parts.missing }, failures: parts.failures };
}

const byDay = (transactions: Transaction[], directory: Directory): Statement["days"] =>
  [...Map.groupBy(transactions, ({ day }) => day)].map(([day, items]) => ({
    day,
    transactions: items.map((item) => screenTransaction(item, directory)),
  }));
