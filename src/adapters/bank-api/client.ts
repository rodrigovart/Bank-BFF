import {
  type Account,
  type Bank,
  type BankData,
  BankDataError,
  type Bill,
  type Transaction,
} from "../../screens/bank-data.ts";
import type { Identity } from "../google/metadata.ts";
import { JsonObject } from "./json.ts";

/** Vale para a leitura inteira, com todas as páginas. A tela está esperando: melhor dizer o que faltou. */
const TIMEOUT_MS = 10_000;
/** 10 mil lançamentos. Passar disso em um mês é defeito de paginação. */
const MAX_PAGES = 20;

export type BankApiAccess = { url: string; key: string };

/** `identity` existe quando a hospedagem só deixa entrar serviço conhecido. A chave continua indo junto. */
export function bankApi(
  { url, key }: BankApiAccess,
  fetcher: typeof fetch = fetch,
  identity?: Identity,
): BankData {
  async function get(path: string, signal = AbortSignal.timeout(TIMEOUT_MS)): Promise<JsonObject> {
    let response: Response;
    try {
      const headers: Record<string, string> = { authorization: `Bearer ${key}` };
      // O Cloud Run confere este cabeçalho e entrega o outro intacto.
      if (identity) headers["x-serverless-authorization"] = `Bearer ${await identity(signal)}`;
      response = await fetcher(new URL(path, url), {
        headers,
        // Um redirecionamento levaria a chave para outro endereço.
        redirect: "error",
        signal,
      });
    } catch {
      // O erro original cita o endereço do servidor.
      throw new BankDataError("Não foi possível falar com a Bank-API.");
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new BankDataError(`A Bank-API respondeu ${response.status}.`);
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new BankDataError("A resposta da Bank-API chegou incompleta.");
    }
    return new JsonObject(body);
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

    async bills(cardId) {
      return (await get(`/v1/cards/${encodeURIComponent(cardId)}/bills`)).objects("bills").map(toBill);
    },
  };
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
    accountId: transaction.text("accountId"),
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
  };
}

function toBill(bill: JsonObject): Bill {
  return {
    dueDay: bill.day("dueDay"),
    totalCents: bill.integer("totalCents"),
    currency: bill.text("currency"),
  };
}
