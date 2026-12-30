import type { BankData, Category, RecurringBill, Transaction } from "./bank-data.ts";
import { type CategoryLabel, Directory, labelOf } from "./directory.ts";
import { dayIn, daysBetween, daysOf } from "./month.ts";
import { type Part, Parts } from "./parts.ts";
import { pendingTotal, type ScreenBill, screenBill } from "./recurring-bills.ts";
import { CURRENCY, sumOf } from "./summary.ts";
import { type ScreenTransaction, screenTransaction } from "./transactions.ts";

/** A partir de quanto do limite a categoria aparece em "perto do limite". */
const NEAR_FRACTION = 0.75;

export type BudgetLine = {
  category: CategoryLabel;
  limitCents: number | null;
  spentCents: number;
  /** Contas fixas da categoria ainda a pagar neste mês. */
  pendingCents: number;
};

export type Budget = {
  month: string;
  lastDay: string;
  /** Só das categorias com limite: o resto não entra na conta. */
  limitCents: number;
  spentCents: number;
  pendingCents: number;
  /** Negativo quando os gastos e as contas a pagar passam do orçamento. */
  freeCents: number;
  /** Quanto gastar por dia até o fim do mês. `null` quando não sobrou nada. */
  freePerDayCents: number | null;
  /** Todas as que estão perto do limite ou acima dele. Vai da mais usada para a menos usada, como `onTrack`. */
  nearLimit: BudgetLine[];
  onTrack: BudgetLine[];
  withoutLimit: BudgetLine[];
  unused: BudgetLine[];
  missing: Part[];
};

type CategoryMonth = {
  line: BudgetLine;
  usedFraction: number | null;
  /** O aluguel usa o limite inteiro todo mês, e isso não é um alerta. */
  isOnlyBills: boolean;
};

/** Sem os lançamentos ou as categorias não há orçamento: `null`. */
export async function buildBudget(
  data: BankData,
  now: Date,
): Promise<{ screen: Budget | null; failures: string[] }> {
  const { today, month, from, to } = monthIn(now);
  const parts = new Parts();
  const [transactions, categories, bills] = await Promise.all([
    parts.load("transactions", data.transactions(from, to)),
    parts.load("categories", data.categories()),
    parts.load("recurringBills", data.recurringBills(month)),
  ]);
  if (transactions === null || categories === null) return { screen: null, failures: parts.failures };

  const spent = Map.groupBy(transactions.filter(isExpense), ({ categoryId }) => categoryId);
  const pending = Map.groupBy((bills ?? []).filter(isPending), ({ categoryId }) => categoryId);
  const all = categories.map((category) =>
    categoryMonth(category, spent.get(category.id) ?? [], pending.get(category.id) ?? []),
  );
  const limited = all.filter(({ usedFraction }) => usedFraction !== null);
  const used = limited
    .filter(({ line }) => line.spentCents > 0)
    .sort((a, b) => (b.usedFraction ?? 0) - (a.usedFraction ?? 0));
  const isNear = ({ usedFraction, isOnlyBills }: CategoryMonth) =>
    (usedFraction ?? 0) > 1 || (!isOnlyBills && (usedFraction ?? 0) >= NEAR_FRACTION);
  const linesOf = (items: CategoryMonth[]) => items.map(({ line }) => line);
  const total = (field: "limitCents" | "spentCents" | "pendingCents") =>
    limited.reduce((sum, { line }) => sum + (line[field] ?? 0), 0);

  const limitCents = total("limitCents");
  const spentCents = total("spentCents");
  const pendingCents = total("pendingCents");
  const freeCents = limitCents - spentCents - pendingCents;
  const daysLeft = daysBetween(today, to) + 1;
  return {
    screen: {
      month,
      lastDay: to,
      limitCents,
      spentCents,
      pendingCents,
      freeCents,
      // Para baixo: seguir o número até o fim nunca passa do orçamento.
      freePerDayCents: freeCents > 0 ? Math.floor(freeCents / daysLeft) : null,
      nearLimit: linesOf(used.filter(isNear)),
      onTrack: linesOf(used.filter((item) => !isNear(item))),
      withoutLimit: linesOf(all.filter(({ line }) => line.limitCents === null && hasMovement(line))),
      unused: linesOf(limited.filter(({ line }) => line.spentCents === 0)),
      missing: parts.missing,
    },
    failures: parts.failures,
  };
}

export type CategoryBudget = {
  line: BudgetLine;
  /** Do mais novo para o mais antigo. */
  transactions: ScreenTransaction[];
  pendingBills: ScreenBill[];
};

/** Uma categoria no mês atual. `null` quando ela não existe mais. */
export async function buildCategoryBudget(
  data: BankData,
  id: string,
  now: Date,
): Promise<CategoryBudget | null> {
  const { today, month, from, to } = monthIn(now);
  const [transactions, categories, bills, banks] = await Promise.all([
    data.transactions(from, to),
    data.categories(),
    data.recurringBills(month),
    data.banks(),
  ]);
  const category = categories.find((item) => item.id === id);
  if (!category) return null;
  const spent = transactions.filter((item) => item.categoryId === id && isExpense(item));
  const pending = bills.filter((item) => item.categoryId === id && isPending(item));
  const directory = new Directory(banks, categories);
  return {
    line: categoryMonth(category, spent, pending).line,
    transactions: spent.map((item) => screenTransaction(item, directory)),
    pendingBills: pending.map((bill) => screenBill(bill, directory, today)),
  };
}

function monthIn(now: Date) {
  const today = dayIn(now);
  const month = today.slice(0, 7);
  return { today, month, ...daysOf(month) };
}

const isExpense = ({ direction, countsInTotals, currency }: Transaction) =>
  direction === "out" && countsInTotals && currency === CURRENCY;
const isPending = ({ payment }: RecurringBill) => payment === null;
const hasMovement = ({ spentCents, pendingCents }: BudgetLine) => spentCents > 0 || pendingCents > 0;

function categoryMonth(
  category: Category,
  transactions: Transaction[],
  bills: RecurringBill[],
): CategoryMonth {
  const limitCents = category.monthlyLimitCents;
  const spentCents = sumOf(transactions);
  return {
    line: { category: labelOf(category), limitCents, spentCents, pendingCents: pendingTotal(bills) },
    usedFraction: limitCents === null ? null : spentCents / limitCents,
    isOnlyBills:
      transactions.length > 0 && transactions.every(({ recurringBillId }) => recurringBillId !== null),
  };
}
