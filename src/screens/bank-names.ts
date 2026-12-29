const NAMES = new Map([
  ["c6", "C6 Bank"],
  ["itau", "Itaú"],
  ["mercado-pago", "Mercado Pago"],
  ["nubank", "Nubank"],
  ["santander", "Santander"],
]);

/** A API identifica o banco por um código. Um que ainda não está aqui aparece com o próprio código. */
export const bankName = (bank: string): string => NAMES.get(bank) ?? bank;
