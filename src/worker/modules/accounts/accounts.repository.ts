import type { Database } from "@worker/platform/database/database";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { bank, bankAccount } from "./accounts.schema";

const bankColumns = {
  id: bank.id,
  name: bank.name,
  pluggyItemId: bank.pluggyItemId,
  active: bank.active,
  status: bank.status,
  syncedAt: bank.syncedAt,
};

const accountColumns = {
  id: bankAccount.id,
  bankId: bankAccount.bankId,
  pluggyAccountId: bankAccount.pluggyAccountId,
  type: bankAccount.type,
  originalName: bankAccount.originalName,
  displayName: bankAccount.displayName,
  lastDigits: bankAccount.lastDigits,
  syncEnabled: bankAccount.syncEnabled,
  reviewedAt: bankAccount.reviewedAt,
  missingSince: bankAccount.missingSince,
};

export type Bank = Pick<typeof bank.$inferSelect, keyof typeof bankColumns>;
export type BankAccount = Pick<typeof bankAccount.$inferSelect, keyof typeof accountColumns>;

export type NewBank = Pick<Bank, "id" | "name" | "pluggyItemId" | "syncedAt">;
export type BankChanges = Partial<Omit<Bank, "id">>;
export type AccountEdit = Partial<Pick<BankAccount, "displayName" | "syncEnabled" | "reviewedAt">>;

/** What Pluggy tells about an account. */
export type AccountData = Pick<
  BankAccount,
  "pluggyAccountId" | "type" | "originalName" | "lastDigits"
>;

/** What reading a bank changes in the stored accounts. */
export interface AccountChanges {
  inserted: AccountData[];
  /** Stored accounts that were found again, which now belong to the bank that was read. */
  found: (AccountData & { id: string })[];
  /** IDs of the stored accounts that the bank no longer returns. */
  missing: string[];
}

const noChanges: AccountChanges = { inserted: [], found: [], missing: [] };

export class AccountsRepository {
  constructor(private readonly database: Database) {}

  listBanks(userId: string): Promise<Bank[]> {
    return this.database
      .select(bankColumns)
      .from(bank)
      .where(eq(bank.userId, userId))
      .orderBy(asc(bank.createdAt), asc(bank.id));
  }

  listAccounts(userId: string): Promise<BankAccount[]> {
    return this.database
      .select(accountColumns)
      .from(bankAccount)
      .where(eq(bankAccount.userId, userId));
  }

  async updateAccount(userId: string, id: string, edit: AccountEdit) {
    const updated = await this.database
      .update(bankAccount)
      .set(edit)
      .where(and(eq(bankAccount.id, id), eq(bankAccount.userId, userId)))
      .returning({ id: bankAccount.id });
    return updated.length > 0;
  }

  /** Records that the user has decided about every account they have so far. */
  async reviewAccounts(userId: string, reviewedAt: Date) {
    await this.database
      .update(bankAccount)
      .set({ reviewedAt })
      .where(and(eq(bankAccount.userId, userId), isNull(bankAccount.reviewedAt)));
  }

  async createBank(userId: string, newBank: NewBank, changes: AccountChanges) {
    await this.database.batch([
      this.database.insert(bank).values({ ...newBank, userId }),
      ...this.accountStatements(userId, newBank.id, changes),
    ]);
  }

  /** Changes a bank and, in the same transaction, the accounts read from it. */
  async saveBank(userId: string, id: string, changes: BankChanges, accounts = noChanges) {
    const [saved] = await this.database.batch([
      this.database
        .update(bank)
        // Drizzle refuses an empty update, and this one also tells whether the bank is the user's.
        .set({ ...changes, updatedAt: new Date() })
        .where(and(eq(bank.id, id), eq(bank.userId, userId)))
        .returning({ id: bank.id }),
      ...this.accountStatements(userId, id, accounts),
    ]);
    return saved.length > 0;
  }

  // One statement per account, because D1 accepts 100 parameters in each.
  private accountStatements(
    userId: string,
    bankId: string,
    { inserted, found, missing }: AccountChanges,
  ): BatchItem<"sqlite">[] {
    const owned = (id: string) => and(eq(bankAccount.id, id), eq(bankAccount.userId, userId));
    const missingSince = new Date();

    return [
      ...found.map(({ id, pluggyAccountId, type, originalName, lastDigits }) =>
        this.database
          .update(bankAccount)
          .set({ bankId, pluggyAccountId, type, originalName, lastDigits, missingSince: null })
          .where(owned(id)),
      ),
      ...missing.map((id) =>
        this.database
          .update(bankAccount)
          .set({ missingSince })
          .where(and(owned(id), isNull(bankAccount.missingSince))),
      ),
      // Two reads of the same bank may run at once and find the same new account.
      ...inserted.map((account) =>
        this.database
          .insert(bankAccount)
          .values({ ...account, userId, bankId })
          .onConflictDoNothing(),
      ),
    ];
  }
}
