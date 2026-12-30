import type { Account, Bank, Category } from "./bank-data.ts";
import { bankName } from "./bank-names.ts";

/** Como uma categoria aparece em uma linha. */
export type CategoryLabel = Pick<Category, "id" | "name" | "symbol">;
export type Source = {
  /** `null` só no dinheiro vivo. */
  id: string | null;
  kind: "account" | "card" | "cash";
  name: string;
  /** Só o banco, para o filtro e o desenho dele. `null` no dinheiro vivo. */
  bankName: string | null;
};

const CASH: Source = { id: null, kind: "cash", name: "Dinheiro", bankName: null };

export const labelOf = ({ id, name, symbol }: Category): CategoryLabel => ({ id, name, symbol });

/** Dá nome às categorias e às contas, que nos lançamentos são só um identificador. */
export class Directory {
  readonly #sources: Map<string, Source>;
  readonly #categories: Map<string, CategoryLabel>;
  /** O que dá para escolher em um lançamento novo. O dinheiro vivo vem primeiro: é para ele que mais serve. */
  readonly openSources: Source[];

  /** `null` é o que não pôde ser lido. */
  constructor(banks: Bank[] | null, categories: Category[] | null) {
    const sources = (banks ?? []).flatMap(sourcesOf);
    this.#sources = new Map(sources.map(({ source, id }) => [id, source]));
    this.#categories = new Map((categories ?? []).map((category) => [category.id, labelOf(category)]));
    const open = sources.filter(({ isRemoved }) => !isRemoved).map(({ source }) => source);
    this.openSources = [
      CASH,
      ...open.filter(({ kind }) => kind === "account"),
      ...open.filter(({ kind }) => kind === "card"),
    ];
  }

  /** `null` quando não dá para dizer de onde é. */
  source(accountId: string | null): Source | null {
    return accountId === null ? CASH : (this.#sources.get(accountId) ?? null);
  }

  /** Sem as categorias, a linha aparece mesmo assim. */
  category(id: string): CategoryLabel {
    return this.#categories.get(id) ?? { id, name: "Sem categoria", symbol: "other" };
  }
}

/** Duas contas do mesmo banco, como a corrente e a poupança, levam também o nome delas. */
function sourcesOf({ bank, accounts }: Bank): { id: string; source: Source; isRemoved: boolean }[] {
  const kindOf = (account: Account) => (account.kind === "credit_card" ? "card" : "account");
  return accounts.map((account) => {
    const kind = kindOf(account);
    const name = kind === "card" ? `Cartão ${bankName(bank)}` : bankName(bank);
    const isOnly = accounts.filter((other) => kindOf(other) === kind).length === 1;
    return {
      id: account.id,
      isRemoved: account.isRemoved,
      source: {
        id: account.id,
        kind,
        name: isOnly ? name : `${name} · ${account.name}`,
        bankName: bankName(bank),
      },
    };
  });
}
