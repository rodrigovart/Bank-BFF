import type { BankData, BillSuggestion, RecurringBill } from "./bank-data.ts";
import { type CategoryLabel, Directory, type Source } from "./directory.ts";
import { dayIn, dayOf, daysBetween } from "./month.ts";
import { type Part, Parts } from "./parts.ts";
import { CURRENCY, sumOf } from "./summary.ts";

export type ScreenBill = Omit<RecurringBill, "categoryId" | "accountId"> & {
  category: CategoryLabel;
  source: Source | null;
  dueDay: string;
  /** Negativo depois do vencimento. */
  daysUntilDue: number;
};
type ScreenSuggestion = Omit<BillSuggestion, "categoryId" | "accountId"> & {
  category: CategoryLabel;
  source: Source | null;
};

export type RecurringBillsScreen = {
  month: string;
  /** As duas na ordem do vencimento. */
  pending: ScreenBill[];
  paid: ScreenBill[];
  pendingTotalCents: number;
  /** O que foi pago e, no resto, o que se espera pagar. */
  totalCents: number;
  suggestion: ScreenSuggestion | null;
  missing: Part[];
};

/** Contas fixas do mês atual. Sem elas não há tela: `null`. */
export async function buildRecurringBills(
  data: BankData,
  now: Date,
): Promise<{ screen: RecurringBillsScreen | null; failures: string[] }> {
  const today = dayIn(now);
  const month = today.slice(0, 7);
  const parts = new Parts();
  const [bills, suggestion, banks, categories] = await Promise.all([
    parts.load("recurringBills", data.recurringBills(month)),
    parts.load("suggestion", data.billSuggestion()),
    parts.load("banks", data.banks()),
    parts.load("categories", data.categories()),
  ]);
  if (bills === null) return { screen: null, failures: parts.failures };

  const directory = new Directory(banks, categories);
  const items = bills.map((bill) => screenBill(bill, directory, today));
  const pending = items.filter(({ payment }) => payment === null);
  const paid = items.filter(({ payment }) => payment !== null);
  const pendingTotalCents = pendingTotal(pending);
  const paidTotal = sumOf(paid.flatMap(({ payment }) => (payment?.currency === CURRENCY ? [payment] : [])));
  return {
    screen: {
      month,
      pending,
      paid,
      pendingTotalCents,
      totalCents: pendingTotalCents + paidTotal,
      suggestion: suggestion && named(suggestion, directory),
      missing: parts.missing,
    },
    failures: parts.failures,
  };
}

/** Só em real, como todas as somas. */
export const pendingTotal = (bills: Pick<RecurringBill, "amountCents" | "currency">[]): number =>
  sumOf(bills.filter(({ currency }) => currency === CURRENCY));

export function screenBill(bill: RecurringBill, directory: Directory, today: string): ScreenBill {
  const dueDay = dayOf(today.slice(0, 7), bill.dayOfMonth);
  return { ...named(bill, directory), dueDay, daysUntilDue: daysBetween(today, dueDay) };
}

function named<T extends { categoryId: string; accountId: string | null }>(
  { categoryId, accountId, ...bill }: T,
  directory: Directory,
) {
  return { ...bill, category: directory.category(categoryId), source: directory.source(accountId) };
}
