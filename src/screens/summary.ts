import type { Total } from "./bank-data.ts";
import type { CategoryLabel, Directory, Source } from "./directory.ts";

export const CURRENCY = "BRL";

export type Summary = {
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  /** Do maior para o menor. */
  spendingByCategory: { category: CategoryLabel; amountCents: number }[];
  /** Do maior para o menor. `null` quando não dá para dizer de onde é. */
  spendingBySource: { source: Source | null; amountCents: number }[];
};

/** Só recebe o que entra nas somas. Quem decide isso é a Bank-API. Outra moeda fica de fora. */
export function summarize(totals: Total[], directory: Directory): Summary {
  const local = totals.filter(({ currency }) => currency === CURRENCY);
  const expenses = local.filter(({ direction }) => direction === "out");
  const incomeCents = sumOf(local.filter(({ direction }) => direction === "in"));
  const expenseCents = sumOf(expenses);
  const byCategory = [...Map.groupBy(expenses, ({ categoryId }) => categoryId)].map(([id, items]) => ({
    category: directory.category(id),
    amountCents: sumOf(items),
  }));
  const bySource = [...Map.groupBy(expenses, ({ accountId }) => accountId)].map(([id, items]) => ({
    source: directory.source(id),
    amountCents: sumOf(items),
  }));
  return {
    incomeCents,
    expenseCents,
    balanceCents: incomeCents - expenseCents,
    spendingByCategory: largestFirst(byCategory, ({ category }) => category.name),
    spendingBySource: largestFirst(bySource, ({ source }) => source?.name ?? ""),
  };
}

export const sumOf = (items: { amountCents: number }[]): number =>
  items.reduce((sum, { amountCents }) => sum + amountCents, 0);

/** Gasto zero não é um gasto. No empate, vale a ordem do alfabeto. */
const largestFirst = <T extends { amountCents: number }>(items: T[], name: (item: T) => string): T[] =>
  items
    .filter(({ amountCents }) => amountCents > 0)
    .sort((a, b) => b.amountCents - a.amountCents || name(a).localeCompare(name(b), "pt-BR"));
