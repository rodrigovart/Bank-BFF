/** O formato do que o app manda. O tamanho dos nomes e as regras são da Bank-API, que responde com uma frase. */
const MAX_CENTS = 100_000_000_000;

export const month = {
  type: "string",
  pattern: "^20\\d{2}-(0[1-9]|1[0-2])$",
  description: "Em `AAAA-MM`.",
} as const;
/** Precisa ter algo além de espaço. O caractere nulo, o banco de dados recusa. */
export const searchText = {
  type: "string",
  maxLength: 100,
  pattern: "^[^\\u0000]*[^\\s\\u0000][^\\u0000]*$",
} as const;
const day = { type: "string", format: "date", pattern: "^(?!0000)" } as const;
/** O formato `uuid` do validador também aceita `urn:uuid:…`, que a Bank-API recusa. */
export const uuid = {
  type: "string",
  pattern: "^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$",
} as const;
/** As de fábrica têm nome, como `rent`. As da pessoa, um UUID. */
export const categoryId = { type: "string", pattern: "^[0-9a-zA-Z-]{1,40}$" } as const;
const accountId = { ...uuid, type: ["string", "null"], description: "`null` é dinheiro vivo." } as const;
const cents = { type: "integer", minimum: 1, maximum: MAX_CENTS } as const;
const name = { type: "string", maxLength: 500 } as const;
const flag = { type: "boolean" } as const;
const oneOf = (...values: string[]) => ({ type: "string", enum: values });

/**
 * Todo campo é obrigatório: um esquecido não pode virar um valor padrão sem ninguém ver.
 * O que vier a mais é descartado, e não chega à Bank-API.
 */
export const input = <P extends Record<string, object>>(properties: P) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});

export const categoryFields = {
  name,
  symbol: { type: "string", pattern: "^[a-z_]{1,30}$" },
  monthlyLimitCents: { ...cents, type: ["integer", "null"], description: "`null` é sem limite." },
};
export const billFields = {
  name,
  amountCents: cents,
  amountVaries: flag,
  dayOfMonth: { type: "integer", minimum: 1, maximum: 31 },
  categoryId,
  accountId,
};
export const transactionFields = {
  description: name,
  amountCents: cents,
  direction: oneOf("in", "out"),
  categoryId,
  accountId,
  day,
  repeatsMonthly: flag,
};
export const editFields = { categoryId, countsInTotals: flag, placeRule: oneOf("keep", "set", "remove") };
export const paymentFields = { isPaid: flag };
export const dismissalFields = { name };
