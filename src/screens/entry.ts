import type { BankData, PlaceRule } from "./bank-data.ts";
import { type CategoryLabel, Directory, labelOf, type Source } from "./directory.ts";
import { type ScreenTransaction, screenTransaction } from "./transactions.ts";

/** O que as telas de lançamento novo e de conta fixa deixam escolher. */
export type EntryOptions = { categories: CategoryLabel[]; sources: Source[]; placeRules: PlaceRule[] };

/** Meia lista enganaria quem escolhe: aqui, a falha de uma parte é a falha de tudo. */
export async function buildEntryOptions(data: BankData): Promise<EntryOptions> {
  const [banks, categories, placeRules] = await Promise.all([
    data.banks(),
    data.categories(),
    data.placeRules(),
  ]);
  return {
    categories: categories.map(labelOf),
    sources: new Directory(banks, categories).openSources,
    placeRules,
  };
}

export type TransactionDetail = {
  transaction: ScreenTransaction;
  categories: CategoryLabel[];
  /** A categoria em que os próximos lançamentos deste lugar já entram. */
  placeCategoryId: string | null;
};

/** `null` quando o lançamento não existe mais. */
export async function buildTransactionDetail(data: BankData, id: string): Promise<TransactionDetail | null> {
  const [found, banks, categories] = await Promise.all([
    data.transaction(id),
    data.banks(),
    data.categories(),
  ]);
  return (
    found && {
      transaction: screenTransaction(found.transaction, new Directory(banks, categories)),
      categories: categories.map(labelOf),
      placeCategoryId: found.placeCategoryId,
    }
  );
}
