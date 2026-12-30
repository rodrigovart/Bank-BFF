/** O que as telas pedem. Dinheiro em centavos, dia em `AAAA-MM-DD`, mês em `AAAA-MM`. */
export type BankState = "connected" | "updating" | "outdated" | "needs_reconnection";

export type Account = { id: string; name: string; currency: string } & (
  | { kind: "checking" | "savings"; balanceCents: number }
  | { kind: "credit_card"; limitCents: number | null; usedLimitCents: number | null }
);

export type Bank = {
  bank: string;
  state: BankState;
  lastUpdatedAt: string | null;
  /** `isRemoved` é a conta que deixou de vir do banco: o histórico vale, o saldo não. */
  accounts: (Account & { isRemoved: boolean })[];
};

export type Transaction = {
  id: string;
  /** `null` é dinheiro vivo. */
  accountId: string | null;
  day: string;
  description: string;
  amountCents: number;
  currency: string;
  direction: "in" | "out";
  status: "posted" | "pending";
  purpose: "regular" | "card_bill" | "own_transfer";
  installment: { number: number; total: number } | null;
  /** O mês da fatura em que a compra do cartão cai. */
  billMonth: string | null;
  categoryId: string;
  countsInTotals: boolean;
  /** A conta fixa que este lançamento pagou. */
  recurringBillId: string | null;
  isManual: boolean;
};

export type Category = {
  id: string;
  name: string;
  /** O nome do desenho, que só o app conhece. */
  symbol: string;
  monthlyLimitCents: number | null;
  transactionCount: number;
};

/** Uma parte das somas de um mês. */
export type Total = {
  direction: "in" | "out";
  currency: string;
  categoryId: string;
  accountId: string | null;
  amountCents: number;
};

type BillFields = {
  name: string;
  amountCents: number;
  amountVaries: boolean;
  /** De 1 a 31. Em um mês mais curto, vale o último dia. */
  dayOfMonth: number;
  categoryId: string;
  accountId: string | null;
};
export type RecurringBill = BillFields & {
  id: string;
  currency: string;
  payment: { transactionId: string; day: string; amountCents: number; currency: string } | null;
};
export type BillSuggestion = BillFields & { currency: string; monthCount: number };
export type PlaceRule = { place: string; categoryId: string };

export type Bill = { dueDay: string; totalCents: number; currency: string };

export interface BankData {
  banks(): Promise<Bank[]>;
  /** Do mais novo ao mais antigo, com as duas pontas do período incluídas. */
  transactions(from: string, to: string): Promise<Transaction[]>;
  bills(cardId: string): Promise<Bill[]>;
  /** Os que têm lançamento. */
  months(): Promise<string[]>;
  /** Em todos os meses, no nome e na categoria. Do mais novo ao mais antigo, até `limit`. */
  search(text: string, limit: number): Promise<{ transactions: Transaction[]; hasMore: boolean }>;
  /** `null` quando não existe. */
  transaction(id: string): Promise<{ transaction: Transaction; placeCategoryId: string | null } | null>;
  /** Com os dois meses incluídos. */
  totals(from: string, to: string): Promise<(Total & { month: string })[]>;
  /** Na ordem das listas. */
  categories(): Promise<Category[]>;
  placeRules(): Promise<PlaceRule[]>;
  /** Com o que as pagou no mês. */
  recurringBills(month: string): Promise<RecurringBill[]>;
  billSuggestion(): Promise<BillSuggestion | null>;
}

export type NewCategory = Pick<Category, "id" | "name" | "symbol" | "monthlyLimitCents">;
export type NewRecurringBill = BillFields & { id: string };
export type NewTransaction = Pick<
  Transaction,
  "id" | "accountId" | "day" | "description" | "amountCents" | "direction" | "categoryId"
> & { repeatsMonthly: boolean };
export type TransactionEdit = {
  categoryId: string;
  countsInTotals: boolean;
  placeRule: "keep" | "set" | "remove";
};

/** O que a pessoa muda. Quem cria escolhe o `id`: repetir o pedido não grava de novo. */
export interface BankChanges {
  addCategory(category: NewCategory): Promise<void>;
  updateCategory(category: NewCategory): Promise<void>;
  /** O que é dela passa para `destinationId`. */
  deleteCategory(id: string, destinationId: string): Promise<void>;
  addTransaction(transaction: NewTransaction): Promise<void>;
  updateTransaction(id: string, edit: TransactionEdit): Promise<void>;
  deleteTransaction(id: string): Promise<void>;
  addRecurringBill(bill: NewRecurringBill): Promise<void>;
  updateRecurringBill(bill: NewRecurringBill): Promise<void>;
  deleteRecurringBill(id: string): Promise<void>;
  setPaid(billId: string, isPaid: boolean): Promise<void>;
  dismissSuggestion(name: string): Promise<void>;
}

/** A Bank-API recusou a mudança. A mensagem é para quem usa o app. */
export class RefusedChange extends Error {
  readonly status: RefusalStatus;

  constructor(status: RefusalStatus, message: string) {
    super(message);
    this.name = "RefusedChange";
    this.status = status;
  }
}
export type RefusalStatus = 404 | 409 | 422;

/** A mensagem vai para o log: não leva dado do usuário nem endereço. */
export class BankDataError extends Error {}
