/** O contrato com o app, que também gera a página `/docs`. Campo que não está aqui não sai na resposta. */
const text = { type: "string" } as const;
const integer = { type: "integer" } as const;
const day = { type: "string", format: "date" } as const;
const flag = { type: "boolean" } as const;
const optionalText = { type: ["string", "null"] } as const;
const optionalInteger = { type: ["integer", "null"] } as const;

const object = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
});
const list = (items: object) => ({ type: "array", items });
const oneOf = (...values: string[]) => ({ type: "string", enum: values });
const about = <S extends object>(schema: S, description: string) => ({ ...schema, description });
const optional = <S extends { type: string }>(schema: S) => ({ ...schema, type: [schema.type, "null"] });

const failure = (description: string) => about(object({ error: text }), description);

/** O que toda rota de tela tem em comum. */
export const protectedRoute = { security: [{ key: [] }] };
export const failures = {
  400: failure("Parâmetro ausente ou fora do formato."),
  401: failure("Aparelho não pareado, cancelado ou há 90 dias sem uso."),
  code: failure("Código errado, vencido ou já usado."),
  429: failure("Muitas chamadas seguidas da mesma origem. `retry-after` diz quantos segundos esperar."),
  503: failure(
    "A Bank-API ou o banco de dados não respondeu. Tente de novo: a chave ou o código continua valendo.",
  ),
};

export const pairedResponse = object({ token: about(text, "A chave do aparelho.") });

const missing = about(
  list(oneOf("banks", "transactions", "bills")),
  "O que não pôde ser lido agora. O resto da tela vale.",
);

const summary = object({
  incomeCents: integer,
  expenseCents: integer,
  balanceCents: integer,
  foreignCount: about(integer, "Lançamentos em outra moeda, que ficaram fora das somas."),
});

const account = object({ id: text, name: text, currency: text, balanceCents: integer });
const card = object({
  id: text,
  name: text,
  currency: text,
  limitCents: optionalInteger,
  usedLimitCents: about(optionalInteger, "Inclui parcelas futuras: não é o valor da fatura."),
  nextBill: about(
    optional(object({ dueDay: day, totalCents: integer, currency: text })),
    "A próxima fatura já fechada. Não diz se foi paga.",
  ),
});

export const homeResponse = object({
  month: text,
  summary: optional(summary),
  accountsTotalCents: about(optionalInteger, "Soma das contas em real."),
  banks: optional(
    list(
      object({
        id: text,
        name: text,
        state: about(
          oneOf("connected", "updating", "outdated", "needs_reconnection"),
          "Em `needs_reconnection`, os dados são os da última leitura.",
        ),
        lastUpdatedAt: optionalText,
        accounts: list(account),
        cards: list(card),
      }),
    ),
  ),
  missing,
});

const transaction = object({
  id: text,
  description: text,
  amountCents: about(integer, "Sempre positivo. O sentido está em `direction`."),
  currency: text,
  direction: oneOf("in", "out"),
  status: oneOf("posted", "pending"),
  purpose: about(
    oneOf("regular", "card_bill", "own_transfer"),
    "Fatura paga e transferência entre contas próprias aparecem, mas não entram nas somas.",
  ),
  installment: optional(object({ number: integer, total: integer })),
  source: optional(object({ bankName: text, isCard: flag })),
});

export const statementResponse = object({
  month: text,
  summary,
  days: list(object({ day, transactions: list(transaction) })),
  missing,
});
