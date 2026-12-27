import {
  type PluggyAccountType,
  PluggyError,
  type PluggyTransactionPage,
} from "@worker/modules/pluggy/pluggy.client";
import { PluggyUnavailableError } from "@worker/modules/pluggy/pluggy.errors";
import type { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import { toTransactionData } from "./import-rules";
import type { ReadPeriod, TransactionsRepository } from "./transactions.repository";

export interface ImportAccount {
  id: string;
  pluggyAccountId: string;
  type: PluggyAccountType;
}

export interface PageToRead extends ReadPeriod {
  /** What reading the page before returned, or `null` to read the first one. */
  after: string | null;
}

/**
 * Imports the transactions of an account in a run, which is one `importPage` for each page and then one
 * `finish`. Every step can be repeated, but the steps of an older run must not come after a newer one.
 */
export class TransactionImportService {
  constructor(
    private readonly repository: TransactionsRepository,
    private readonly pluggy: PluggyService,
  ) {}

  /** Reads and saves one page. Returns the `after` of the next one, or `null` when it was the last. */
  async importPage(
    userId: string,
    account: ImportAccount,
    page: PageToRead,
  ): Promise<string | null> {
    const { transactions, next } = await this.readPage(userId, account, page);
    const imported = transactions.flatMap(
      (transaction) => toTransactionData(account.type, transaction) ?? [],
    );
    if (imported.length > 0) {
      await this.repository.savePage(userId, account.id, page.runId, imported);
    }
    return next;
  }

  /** Only after the last page, or what was not read yet would be marked as missing. */
  async finish(userId: string, account: Pick<ImportAccount, "id">, period: ReadPeriod) {
    const replacements = await this.repository.listReplacements(userId, account.id, period);
    await this.repository.closeRun(userId, account.id, period, replacements);
  }

  /** How many transactions the run added, in every account. It is only final after each `finish`. */
  countNew(userId: string, runId: string) {
    return this.repository.countFirstSeen(userId, runId);
  }

  private async readPage(
    userId: string,
    { pluggyAccountId }: ImportAccount,
    { from, after }: PageToRead,
  ): Promise<PluggyTransactionPage> {
    const session = await this.pluggy.connect(userId);
    try {
      return await session.listTransactions(pluggyAccountId, { dateFrom: from, after });
    } catch (error) {
      if (!(error instanceof PluggyError)) {
        throw error;
      }
      throw new PluggyUnavailableError(error);
    }
  }
}
