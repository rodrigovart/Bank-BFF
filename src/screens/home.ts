import type { Bank, BankData, BankState, Bill } from "./bank-data.ts";
import { bankName } from "./bank-names.ts";
import { Directory } from "./directory.ts";
import { dayIn, daysOf } from "./month.ts";
import { type Part, Parts } from "./parts.ts";
import { CURRENCY } from "./summary.ts";
import { type MonthSummary, summarizeTransactions } from "./transactions.ts";

type HomeAccount = { id: string; name: string; currency: string; balanceCents: number };
type HomeCard = {
  id: string;
  name: string;
  currency: string;
  limitCents: number | null;
  usedLimitCents: number | null;
  /** A próxima fatura já fechada. A API não informa se ela foi paga. */
  nextBill: Bill | null;
};
type HomeBank = {
  id: string;
  name: string;
  state: BankState;
  lastUpdatedAt: string | null;
  accounts: HomeAccount[];
  cards: HomeCard[];
};

export type Home = {
  month: string;
  summary: MonthSummary | null;
  /** Soma das contas em real. */
  accountsTotalCents: number | null;
  banks: HomeBank[] | null;
  missing: Part[];
};

/** Início: as somas do mês atual e a situação de cada banco hoje. */
export async function buildHome(data: BankData, now: Date): Promise<{ screen: Home; failures: string[] }> {
  const today = dayIn(now);
  const month = today.slice(0, 7);
  const { from, to } = daysOf(month);
  const parts = new Parts();
  const [transactions, banks, categories] = await Promise.all([
    parts.load("transactions", data.transactions(from, to)),
    parts.load("banks", data.banks()),
    parts.load("categories", data.categories()),
  ]);
  const homeBanks = banks && (await buildAll(banks, data, parts, today));

  const screen: Home = {
    month,
    summary: transactions && summarizeTransactions(transactions, new Directory(banks, categories)),
    accountsTotalCents: homeBanks && totalOf(homeBanks),
    banks: homeBanks,
    missing: parts.missing,
  };
  return { screen, failures: parts.failures };
}

export type BanksScreen = { accountsTotalCents: number; banks: HomeBank[]; missing: Part[] };

/** Bancos: as contas e os cartões de cada um hoje. Sem eles não há tela: `null`. */
export async function buildBanks(
  data: BankData,
  now: Date,
): Promise<{ screen: BanksScreen | null; failures: string[] }> {
  const parts = new Parts();
  const banks = await parts.load("banks", data.banks());
  if (banks === null) return { screen: null, failures: parts.failures };
  const all = await buildAll(banks, data, parts, dayIn(now));
  const screen = { accountsTotalCents: totalOf(all), banks: all, missing: parts.missing };
  return { screen, failures: parts.failures };
}

const buildAll = (banks: Bank[], data: BankData, parts: Parts, today: string) =>
  Promise.all(banks.map((bank) => buildBank(bank, data, parts, today)));

const totalOf = (banks: HomeBank[]) =>
  banks
    .flatMap(({ accounts }) => accounts)
    .filter(({ currency }) => currency === CURRENCY)
    .reduce((sum, { balanceCents }) => sum + balanceCents, 0);

async function buildBank(bank: Bank, data: BankData, parts: Parts, today: string): Promise<HomeBank> {
  const accounts: HomeAccount[] = [];
  const cards: Promise<HomeCard>[] = [];
  for (const account of bank.accounts) {
    if (account.isRemoved) continue;
    const { id, name, currency } = account;
    if (account.kind === "credit_card") {
      const { limitCents, usedLimitCents } = account;
      const card = { id, name, currency, limitCents, usedLimitCents };
      cards.push(
        parts
          .load("bills", data.bills(id))
          .then((bills) => ({ ...card, nextBill: nextOf(bills ?? [], today) })),
      );
    } else {
      accounts.push({ id, name, currency, balanceCents: account.balanceCents });
    }
  }
  return {
    id: bank.bank,
    name: bankName(bank.bank),
    state: bank.state,
    lastUpdatedAt: bank.lastUpdatedAt,
    accounts,
    cards: await Promise.all(cards),
  };
}

function nextOf(bills: Bill[], today: string): Bill | null {
  const next = bills
    .filter(({ dueDay }) => dueDay >= today)
    .reduce<Bill | null>(
      (first, bill) => (first === null || bill.dueDay < first.dueDay ? bill : first),
      null,
    );
  return next && { dueDay: next.dueDay, totalCents: next.totalCents, currency: next.currency };
}
