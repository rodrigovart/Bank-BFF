import type { BankData } from "./bank-data.ts";
import { type CategoryLabel, Directory } from "./directory.ts";
import { dayIn, monthsUntil } from "./month.ts";
import { type Part, Parts } from "./parts.ts";
import { type Summary, summarize } from "./summary.ts";

const MONTH_COUNT = 12;

export type YearScreen = {
  /** Do mais antigo para o atual. */
  months: ({ month: string } & Summary)[];
  /**
   * O mês atual fica de fora, porque baixaria a média. Os de antes do primeiro lançamento também: a pessoa ainda não
   * usava o app. `null` enquanto nenhum mês fechou.
   */
  closed: {
    count: number;
    incomeCents: number;
    expenseCents: number;
    balanceCents: number;
    averageBalanceCents: number;
    averageExpenseCents: number;
  } | null;
  /** As que têm gasto em algum dos meses, da que mais pesou para a que menos pesou. */
  categories: { category: CategoryLabel; averageExpenseCents: number | null }[];
  missing: Part[];
};

/** Os últimos 12 meses, contando o atual. Sem as somas não há tela: `null`. */
export async function buildYear(
  data: BankData,
  now: Date,
): Promise<{ screen: YearScreen | null; failures: string[] }> {
  const range = monthsUntil(dayIn(now).slice(0, 7), MONTH_COUNT);
  const [first = "", last = ""] = [range[0], range.at(-1)];
  const parts = new Parts();
  const [totals, banks, categories] = await Promise.all([
    parts.load("transactions", data.totals(first, last)),
    parts.load("banks", data.banks()),
    parts.load("categories", data.categories()),
  ]);
  if (totals === null) return { screen: null, failures: parts.failures };

  const directory = new Directory(banks, categories);
  const byMonth = Map.groupBy(totals, ({ month }) => month);
  const months = range.map((month) => ({ month, ...summarize(byMonth.get(month) ?? [], directory) }));
  const beforeCurrent = months.slice(0, -1);
  const firstUsed = beforeCurrent.findIndex(
    ({ incomeCents, expenseCents }) => incomeCents + expenseCents > 0,
  );
  const closed = firstUsed === -1 ? [] : beforeCurrent.slice(firstUsed);

  const sum = (field: "incomeCents" | "expenseCents" | "balanceCents") =>
    closed.reduce((total, item) => total + item[field], 0);
  const averageOf = (cents: number) => Math.round(cents / closed.length);
  const spentIn = (items: Summary[], id: string) =>
    items
      .flatMap(({ spendingByCategory }) => spendingByCategory)
      .reduce((total, { category, amountCents }) => (category.id === id ? total + amountCents : total), 0);
  // As somas do período já saem da maior para a menor categoria.
  const { spendingByCategory } = summarize(totals, directory);
  return {
    screen: {
      months,
      closed:
        closed.length === 0
          ? null
          : {
              count: closed.length,
              incomeCents: sum("incomeCents"),
              expenseCents: sum("expenseCents"),
              balanceCents: sum("balanceCents"),
              averageBalanceCents: averageOf(sum("balanceCents")),
              averageExpenseCents: averageOf(sum("expenseCents")),
            },
      categories: spendingByCategory.map(({ category }) => ({
        category,
        averageExpenseCents: closed.length === 0 ? null : averageOf(spentIn(closed, category.id)),
      })),
      missing: parts.missing,
    },
    failures: parts.failures,
  };
}
