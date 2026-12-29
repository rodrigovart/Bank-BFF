/** O contrato com o app. Campo que não está aqui não sai na resposta. */
const text = { type: "string" } as const;
const integer = { type: "integer" } as const;
const flag = { type: "boolean" } as const;
const optionalText = { type: ["string", "null"] } as const;
const optionalInteger = { type: ["integer", "null"] } as const;

const object = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
});
const list = (items: object) => ({ type: "array", items });
const optional = (schema: object) => ({ ...schema, nullable: true });

const summary = object({
  incomeCents: integer,
  expenseCents: integer,
  balanceCents: integer,
  foreignCount: integer,
});

const account = object({ id: text, name: text, currency: text, balanceCents: integer });
const card = object({
  id: text,
  name: text,
  currency: text,
  limitCents: optionalInteger,
  usedLimitCents: optionalInteger,
  nextBill: optional(object({ dueDay: text, totalCents: integer, currency: text })),
});

export const homeResponse = object({
  month: text,
  summary: optional(summary),
  accountsTotalCents: optionalInteger,
  banks: optional(
    list(
      object({
        id: text,
        name: text,
        state: text,
        lastUpdatedAt: optionalText,
        accounts: list(account),
        cards: list(card),
      }),
    ),
  ),
  missing: list(text),
});

const transaction = object({
  id: text,
  description: text,
  amountCents: integer,
  currency: text,
  direction: text,
  status: text,
  purpose: text,
  installment: optional(object({ number: integer, total: integer })),
  source: optional(object({ bankName: text, isCard: flag })),
});

export const statementResponse = object({
  month: text,
  summary,
  days: list(object({ day: text, transactions: list(transaction) })),
  missing: list(text),
});
