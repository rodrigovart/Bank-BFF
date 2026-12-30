import { BankDataError } from "./bank-data.ts";

export type Part =
  "banks" | "transactions" | "bills" | "categories" | "recurringBills" | "suggestion" | "months";

/** Junta as partes de uma tela. A que falha vira `null` e fica anotada, sem derrubar as outras. */
export class Parts {
  readonly missing: Part[] = [];
  /** Motivos, para o log. */
  readonly failures: string[] = [];

  async load<T>(part: Part, reading: Promise<T>): Promise<T | null> {
    try {
      return await reading;
    } catch (error) {
      // Defeito nosso não se disfarça de falha da API.
      if (!(error instanceof BankDataError)) throw error;
      if (!this.missing.includes(part)) this.missing.push(part);
      this.failures.push(`${part}: ${error.message}`);
      return null;
    }
  }
}
