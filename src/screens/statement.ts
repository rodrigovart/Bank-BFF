import type { Bank, BankData, Transaction } from "./bank-data.ts";
import { bankName } from "./bank-names.ts";
import { daysOf } from "./month.ts";
import { type Part, Parts } from "./parts.ts";
import { type Summary, summarize } from "./summary.ts";

type Source = { bankName: string; isCard: boolean };
type StatementTransaction = Omit<Transaction, "accountId" | "day"> & { source: Source | null };

export type Statement = {
  month: string;
  summary: Summary;
  /** Do dia mais novo ao mais antigo. */
  days: { day: string; transactions: StatementTransaction[] }[];
  missing: Part[];
};

/** Extrato de um mês. Sem os lançamentos não há tela: `null`. Sem os bancos, falta só dizer de onde é cada um. */
export async function buildStatement(
  data: BankData,
  month: string,
): Promise<{ screen: Statement | null; failures: string[] }> {
  const { from, to } = daysOf(month);
  const parts = new Parts();
  const [transactions, banks] = await Promise.all([
    parts.load("transactions", data.transactions(from, to)),
    parts.load("banks", data.banks()),
  ]);
  if (transactions === null) return { screen: null, failures: parts.failures };

  const sources = sourcesOf(banks ?? []);
  const days = [...Map.groupBy(transactions, ({ day }) => day)].map(([day, items]) => ({
    day,
    transactions: items.map(({ accountId, day: _, ...item }) => ({
      ...item,
      source: sources.get(accountId) ?? null,
    })),
  }));
  return {
    screen: { month, summary: summarize(transactions), days, missing: parts.missing },
    failures: parts.failures,
  };
}

function sourcesOf(banks: Bank[]): Map<string, Source> {
  return new Map(
    banks.flatMap(({ bank, accounts }) =>
      accounts.map(
        ({ id, kind }) => [id, { bankName: bankName(bank), isCard: kind === "credit_card" }] as const,
      ),
    ),
  );
}
