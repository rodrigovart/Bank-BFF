import { BankDataError } from "../../screens/bank-data.ts";

const invalid = (field: string) =>
  new BankDataError(`A Bank-API devolveu o campo "${field}" fora do formato esperado.`);

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Lê uma resposta que ainda não foi validada. O erro cita só o nome do campo, nunca o valor. */
export class JsonObject {
  readonly #fields: Record<string, unknown>;

  constructor(value: unknown, field = "resposta") {
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw invalid(field);
    this.#fields = value as Record<string, unknown>;
  }

  optionalText(field: string): string | null {
    const value = this.#fields[field] ?? null;
    if (value !== null && typeof value !== "string") throw invalid(field);
    return value;
  }

  text(field: string): string {
    return this.optionalText(field) ?? this.#missing(field);
  }

  day(field: string): string {
    const value = this.text(field);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid(field);
    return value;
  }

  /** Centavos e contagens. Número quebrado é defeito, e não algo a arredondar. */
  optionalInteger(field: string): number | null {
    const value = this.#fields[field] ?? null;
    if (value !== null && !Number.isSafeInteger(value)) throw invalid(field);
    return value as number | null;
  }

  integer(field: string): number {
    return this.optionalInteger(field) ?? this.#missing(field);
  }

  flag(field: string): boolean {
    const value = this.#fields[field];
    if (typeof value !== "boolean") throw invalid(field);
    return value;
  }

  optionalObject(field: string): JsonObject | null {
    const value = this.#fields[field] ?? null;
    return value === null ? null : new JsonObject(value, field);
  }

  object(field: string): JsonObject {
    return this.optionalObject(field) ?? this.#missing(field);
  }

  months(field: string): string[] {
    const list = this.#fields[field];
    if (!Array.isArray(list) || !list.every((item) => typeof item === "string" && MONTH.test(item)))
      throw invalid(field);
    return list;
  }

  objects(field: string): JsonObject[] {
    const value = this.#fields[field];
    if (!Array.isArray(value)) throw invalid(field);
    return value.map((item) => new JsonObject(item, field));
  }

  oneOf<const T extends string>(field: string, options: readonly T[]): T {
    const value = this.text(field);
    return options.find((option) => option === value) ?? this.#missing(field);
  }

  #missing(field: string): never {
    throw invalid(field);
  }
}
