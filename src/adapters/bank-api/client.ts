import {
  type Account,
  type Bank,
  type BankChanges,
  type BankData,
  BankDataError,
  type Bill,
  type BillSuggestion,
  type Category,
  type RecurringBill,
  type RefusalStatus,
  RefusedChange,
  type Transaction,
} from "../../screens/bank-data.ts";
import type { Identity } from "../google/metadata.ts";
import { JsonObject } from "./json.ts";

/** Vale para a leitura inteira, com todas as páginas. A tela está esperando: melhor dizer o que faltou. */
const TIMEOUT_MS = 10_000;
/** 10 mil lançamentos. Passar disso em um mês é defeito de paginação. */
const MAX_PAGES = 20;
const MAX_MESSAGE_LENGTH = 200;
const REFUSALS: readonly number[] = [404, 409, 422] satisfies RefusalStatus[];

export type BankApiAccess = { url: string; key: string };

/** `identity` existe quando a hospedagem só deixa entrar serviço conhecido. A chave continua indo junto. */
export function bankApi(
  { url, key }: BankApiAccess,
  fetcher: typeof fetch = fetch,
  identity?: Identity,
): BankData & BankChanges {
  async function request(
    path: string,
    { headers: extra = {}, ...init }: Omit<RequestInit, "headers"> & { headers?: Record<string, string> },
  ): Promise<Response> {
    try {
      const headers: Record<string, string> = { ...extra, authorization: `Bearer ${key}` };
      // O Cloud Run confere este cabeçalho e entrega o outro intacto.
      if (identity) headers["x-serverless-authorization"] = `Bearer ${await identity()}`;
      return await fetcher(new URL(path, url), {
        ...init,
        headers,
        // Um redirecionamento levaria a chave para outro endereço.
        redirect: "error",
      });
    } catch {
      // O erro original cita o endereço do servidor.
      throw new BankDataError("Não foi possível falar com a Bank-API.");
    }
  }

  async function get(path: string, signal = AbortSignal.timeout(TIMEOUT_MS)): Promise<JsonObject> {
    const response = await request(path, { signal });
    if (!response.ok) return failed(response);
    return bodyOf(response);
  }

  const send = (method: "POST" | "PUT" | "DELETE", path: string, body?: object): Promise<Response> =>
    request(path, {
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body && { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
    });

  async function change(method: "POST" | "PUT" | "DELETE", path: string, body?: object): Promise<void> {
    const response = await send(method, path, body);
    if (REFUSALS.includes(response.status)) {
      const message = (await bodyOf(response)).text("error");
      // Uma frase para a tela é curta. Um texto longo é outra coisa, e não deve chegar ao app.
      if (message.length > MAX_MESSAGE_LENGTH)
        throw new BankDataError("A recusa da Bank-API veio longa demais.");
      throw new RefusedChange(response.status as RefusalStatus, message);
    }
    if (!response.ok) return failed(response);
    await response.body?.cancel();
  }

  return {
    async banks() {
      return (await get("/v1/banks")).objects("banks").map(toBank);
    },

    async transactions(from, to) {
      const transactions: Transaction[] = [];
      const query = new URLSearchParams({ from, to });
      const deadline = AbortSignal.timeout(TIMEOUT_MS);
      for (let page = 1; page <= MAX_PAGES; page++) {
        const body = await get(`/v1/transactions?${query}`, deadline);
        transactions.push(...body.objects("transactions").map(toTransaction));
        const next = body.optionalText("next");
        if (next === null) return transactions;
        query.set("after", next);
      }
      throw new BankDataError("A paginação da Bank-API não terminou.");
    },

    async months() {
      return (await get("/v1/months")).months("months");
    },

    async search(text, limit) {
      const response = await send("POST", "/v1/transactions/search", { text, limit });
      if (!response.ok) return failed(response);
      const body = await bodyOf(response);
      return {
        transactions: body.objects("transactions").map(toTransaction),
        hasMore: body.optionalText("next") !== null,
      };
    },

    async bills(cardId) {
      return (await get(`/v1/cards/${encodeURIComponent(cardId)}/bills`)).objects("bills").map(toBill);
    },

    async transaction(id) {
      const signal = AbortSignal.timeout(TIMEOUT_MS);
      const response = await request(`/v1/transactions/${encodeURIComponent(id)}`, { signal });
      if (response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      if (!response.ok) return failed(response);
      const body = await bodyOf(response);
      return {
        transaction: toTransaction(body.object("transaction")),
        placeCategoryId: body.optionalText("placeCategoryId"),
      };
    },

    async totals(from, to) {
      const body = await get(`/v1/totals?${new URLSearchParams({ from, to })}`);
      return body.objects("totals").map((total) => ({
        month: total.text("month"),
        direction: total.oneOf("direction", ["in", "out"]),
        currency: total.text("currency"),
        categoryId: total.text("categoryId"),
        accountId: total.optionalText("accountId"),
        amountCents: total.integer("amountCents"),
      }));
    },

    async categories() {
      return (await get("/v1/categories")).objects("categories").map(toCategory);
    },

    async placeRules() {
      const body = await get("/v1/place-rules");
      return body
        .objects("rules")
        .map((rule) => ({ place: rule.text("place"), categoryId: rule.text("categoryId") }));
    },

    async recurringBills(month) {
      const body = await get(`/v1/recurring-bills?${new URLSearchParams({ month })}`);
      return body.objects("bills").map(toRecurringBill);
    },

    async billSuggestion() {
      const suggestion = (await get("/v1/recurring-bills/suggestion")).optionalObject("suggestion");
      return suggestion && toSuggestion(suggestion);
    },

    addCategory: (category) => change("POST", "/v1/categories", category),
    updateCategory: ({ id, ...fields }) => change("PUT", `/v1/categories/${encodeURIComponent(id)}`, fields),
    deleteCategory: (id, moveTo) =>
      change("DELETE", `/v1/categories/${encodeURIComponent(id)}?${new URLSearchParams({ moveTo })}`),
    addTransaction: (transaction) => change("POST", "/v1/transactions", transaction),
    updateTransaction: (id, edit) =>
      change("PUT", `/v1/transactions/${encodeURIComponent(id)}/choices`, edit),
    deleteTransaction: (id) => change("DELETE", `/v1/transactions/${encodeURIComponent(id)}`),
    addRecurringBill: (bill) => change("POST", "/v1/recurring-bills", bill),
    updateRecurringBill: ({ id, ...fields }) =>
      change("PUT", `/v1/recurring-bills/${encodeURIComponent(id)}`, fields),
    deleteRecurringBill: (id) => change("DELETE", `/v1/recurring-bills/${encodeURIComponent(id)}`),
    setPaid: (id, isPaid) =>
      change("PUT", `/v1/recurring-bills/${encodeURIComponent(id)}/payment`, { isPaid }),
    dismissSuggestion: (name) => change("POST", "/v1/recurring-bills/suggestion/dismissal", { name }),
  };
}

async function failed(response: Response): Promise<never> {
  await response.body?.cancel();
  throw new BankDataError(`A Bank-API respondeu ${response.status}.`);
}

async function bodyOf(response: Response): Promise<JsonObject> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new BankDataError("A resposta da Bank-API chegou incompleta.");
  }
  return new JsonObject(body);
}

function toBank(bank: JsonObject): Bank {
  return {
    bank: bank.text("bank"),
    state: bank.oneOf("state", ["connected", "updating", "outdated", "needs_reconnection"]),
    lastUpdatedAt: bank.optionalText("lastUpdatedAt"),
    accounts: bank
      .objects("accounts")
      .map((account) => ({ ...toAccount(account), isRemoved: account.optionalText("removedAt") !== null })),
  };
}

function toAccount(account: JsonObject): Account {
  const kind = account.oneOf("kind", ["checking", "savings", "credit_card"]);
  const common = { id: account.text("id"), name: account.text("name"), currency: account.text("currency") };
  if (kind !== "credit_card") return { ...common, kind, balanceCents: account.integer("balanceCents") };
  return {
    ...common,
    kind,
    limitCents: account.optionalInteger("limitCents"),
    usedLimitCents: account.optionalInteger("usedLimitCents"),
  };
}

function toTransaction(transaction: JsonObject): Transaction {
  const installment = transaction.optionalObject("installment");
  return {
    id: transaction.text("id"),
    accountId: transaction.optionalText("accountId"),
    day: transaction.day("day"),
    description: transaction.text("description"),
    amountCents: transaction.integer("amountCents"),
    currency: transaction.text("currency"),
    direction: transaction.oneOf("direction", ["in", "out"]),
    status: transaction.oneOf("status", ["posted", "pending"]),
    purpose: transaction.oneOf("purpose", ["regular", "card_bill", "own_transfer"]),
    installment: installment && {
      number: installment.integer("number"),
      total: installment.integer("total"),
    },
    billMonth: transaction.optionalText("billMonth"),
    categoryId: transaction.text("categoryId"),
    countsInTotals: transaction.flag("countsInTotals"),
    recurringBillId: transaction.optionalText("recurringBillId"),
    isManual: transaction.flag("isManual"),
  };
}

function toBill(bill: JsonObject): Bill {
  return {
    dueDay: bill.day("dueDay"),
    totalCents: bill.integer("totalCents"),
    currency: bill.text("currency"),
  };
}

function toCategory(category: JsonObject): Category {
  return {
    id: category.text("id"),
    name: category.text("name"),
    symbol: category.text("symbol"),
    monthlyLimitCents: category.optionalInteger("monthlyLimitCents"),
    transactionCount: category.integer("transactionCount"),
  };
}

const billFields = (bill: JsonObject) => ({
  name: bill.text("name"),
  amountCents: bill.integer("amountCents"),
  amountVaries: bill.flag("amountVaries"),
  dayOfMonth: bill.integer("dayOfMonth"),
  categoryId: bill.text("categoryId"),
  accountId: bill.optionalText("accountId"),
  currency: bill.text("currency"),
});

function toRecurringBill(bill: JsonObject): RecurringBill {
  const payment = bill.optionalObject("payment");
  return {
    id: bill.text("id"),
    ...billFields(bill),
    payment: payment && {
      transactionId: payment.text("transactionId"),
      day: payment.day("day"),
      amountCents: payment.integer("amountCents"),
      currency: payment.text("currency"),
    },
  };
}

const toSuggestion = (suggestion: JsonObject): BillSuggestion => ({
  ...billFields(suggestion),
  monthCount: suggestion.integer("monthCount"),
});
