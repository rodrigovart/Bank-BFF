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
  404: failure("Não existe mais. A mensagem é para quem usa o app."),
  429: failure("Muitas chamadas seguidas da mesma origem. `retry-after` diz quantos segundos esperar."),
  503: failure(
    "A Bank-API ou o banco de dados não respondeu. Tente de novo: a chave ou o código continua valendo.",
  ),
};

export const codeFailure = failure("Código errado, vencido ou já usado.");
/** As mensagens de 404, 409 e 422 são para quem usa o app. */
export const changeResponses = {
  204: { description: "Gravado.", type: "null" },
  ...failures,
  409: failure("Não combina com o que já existe."),
  422: failure("O valor não serve, e a mensagem diz por quê."),
};

export const codeResponse = object({
  code: about(text, "Pronto para a tela, como `ABCD-2345-EFGH`."),
  expiresInSeconds: about(integer, "Em segundos, e não a hora: o relógio do aparelho pode estar errado."),
});
export const pairedResponse = object({ token: about(text, "A chave do aparelho.") });

const missing = about(
  list(oneOf("banks", "transactions", "bills", "categories", "recurringBills", "suggestion", "months")),
  "O que não pôde ser lido agora. O resto da tela vale.",
);

const category = object({
  id: text,
  name: text,
  symbol: about(text, "O nome do desenho, que só o app conhece."),
});
const source = object({
  id: about(optionalText, "`null` só no dinheiro vivo."),
  kind: oneOf("account", "card", "cash"),
  name: about(text, "Pronto para a tela, como `Cartão Nubank`."),
  bankName: about(optionalText, "Só o banco, como `Nubank`. `null` no dinheiro vivo."),
});
const optionalSource = about(optional(source), "`null` quando não dá para dizer de onde é.");

const summaryFields = {
  incomeCents: integer,
  expenseCents: integer,
  balanceCents: integer,
  spendingByCategory: about(list(object({ category, amountCents: integer })), "Do maior para o menor."),
  spendingBySource: about(
    list(object({ source: optionalSource, amountCents: integer })),
    "Do maior para o menor.",
  ),
};
const summary = object({
  ...summaryFields,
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

const banks = list(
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
);

export const homeResponse = object({
  month: text,
  summary: optional(summary),
  accountsTotalCents: about(optionalInteger, "Soma das contas em real."),
  banks: optional(banks),
  missing,
});

export const banksResponse = object({
  accountsTotalCents: about(integer, "Soma das contas em real."),
  banks,
  missing,
});

const transaction = object({
  id: text,
  day,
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
  billMonth: about(optionalText, "Mês da fatura, em `AAAA-MM`."),
  source: optionalSource,
  category: about(optional(category), "`null` em entrada, que não tem categoria."),
  countsInTotals: about(flag, "Se entra nas somas."),
  recurringBillId: about(optionalText, "A conta fixa que este lançamento pagou."),
  isManual: about(flag, "Lançado à mão. Só estes podem ser apagados."),
});

export const searchResponse = object({
  days: about(list(object({ day, transactions: list(transaction) })), "Do dia mais novo ao mais antigo."),
  hasMore: about(flag, "Há mais do que coube. Um texto mais longo acha menos."),
  missing,
});

export const statementResponse = object({
  month: text,
  months: about(list(text), "Os que dá para escolher, do mais novo ao mais antigo. Tem sempre o atual."),
  summary,
  days: list(object({ day, transactions: list(transaction) })),
  missing,
});

export const yearResponse = object({
  months: about(list(object({ month: text, ...summaryFields })), "Doze, do mais antigo para o atual."),
  closed: about(
    optional(
      object({
        count: integer,
        incomeCents: integer,
        expenseCents: integer,
        balanceCents: integer,
        averageBalanceCents: integer,
        averageExpenseCents: integer,
      }),
    ),
    "Os meses que já fecharam, desde o primeiro com lançamento. `null` enquanto não há nenhum.",
  ),
  categories: about(
    list(
      object({
        category,
        averageExpenseCents: about(optionalInteger, "Por mês fechado. `null` enquanto não há nenhum."),
      }),
    ),
    "As que têm gasto, da que mais pesou para a que menos pesou.",
  ),
  missing,
});

const budgetLine = object({
  category,
  limitCents: about(optionalInteger, "`null` é sem limite."),
  spentCents: integer,
  pendingCents: about(integer, "Contas fixas ainda a pagar neste mês."),
});

export const budgetResponse = object({
  month: text,
  lastDay: day,
  limitCents: about(integer, "Esta e as próximas somas são só das categorias com limite."),
  spentCents: integer,
  pendingCents: integer,
  freeCents: about(integer, "Negativo quando passou do orçamento."),
  freePerDayCents: about(optionalInteger, "Até o fim do mês, contando hoje. `null` se não sobrou nada."),
  nearLimit: about(list(budgetLine), "Perto do limite ou acima, da mais usada para a menos usada."),
  onTrack: list(budgetLine),
  withoutLimit: list(budgetLine),
  unused: list(budgetLine),
  missing,
});

const billFields = {
  name: text,
  amountCents: about(integer, "O valor esperado. Se varia, é o do último pagamento."),
  amountVaries: flag,
  dayOfMonth: about(integer, "De 1 a 31. Em um mês mais curto, vale o último dia."),
  currency: text,
  category,
  source: optionalSource,
};
const recurringBill = object({
  id: text,
  ...billFields,
  dueDay: day,
  daysUntilDue: about(integer, "Zero vence hoje. Negativo já venceu."),
  payment: about(
    optional(object({ transactionId: text, day, amountCents: integer, currency: text })),
    "O lançamento que a pagou neste mês.",
  ),
});

export const categoryBudgetResponse = object({
  line: budgetLine,
  transactions: list(transaction),
  pendingBills: list(recurringBill),
});

export const recurringBillsResponse = object({
  month: text,
  pending: about(list(recurringBill), "Na ordem do vencimento."),
  paid: list(recurringBill),
  pendingTotalCents: integer,
  totalCents: about(integer, "O que foi pago e, no resto, o que se espera pagar."),
  suggestion: about(
    optional(object({ ...billFields, monthCount: about(integer, "Em quantos meses seguidos apareceu.") })),
    "Um gasto que se repete e parece uma conta fixa.",
  ),
  missing,
});

export const categoriesResponse = object({
  categories: list(
    object({
      id: text,
      name: text,
      symbol: text,
      monthlyLimitCents: about(optionalInteger, "`null` é sem limite."),
      transactionCount: integer,
    }),
  ),
});

export const entryOptionsResponse = object({
  categories: list(category),
  sources: about(list(source), "O dinheiro vivo vem primeiro. Em cartão não entra dinheiro."),
  placeRules: about(
    list(
      object({ place: about(text, "O nome sem acento, maiúscula nem espaço sobrando."), categoryId: text }),
    ),
    "A categoria em que cada lugar já entra.",
  ),
});

export const transactionDetailResponse = object({
  transaction,
  categories: list(category),
  placeCategoryId: about(optionalText, "A categoria em que os próximos deste lugar já entram."),
});
