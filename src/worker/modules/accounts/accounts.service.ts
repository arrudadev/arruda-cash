import type { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import { NotFoundError } from "@worker/platform/http/app-error";
import type { AccountsRepository, Bank, BankAccount } from "./accounts.repository";

export interface AccountsOverview {
  canSync: boolean;
  /** Nothing was chosen yet, so nothing may be imported. */
  firstChoice: boolean;
  banks: {
    id: string;
    name: string;
    itemId: string;
    active: boolean;
    status: Bank["status"];
    accounts: {
      id: string;
      originalName: string;
      displayName: string | null;
      type: BankAccount["type"];
      lastDigits: string | null;
      syncEnabled: boolean;
      isNew: boolean;
      isMissing: boolean;
    }[];
  }[];
}

export interface AccountChoice {
  displayName?: string | null | undefined;
  syncEnabled?: boolean | undefined;
}

export type AccountToImport = Pick<BankAccount, "id" | "pluggyAccountId" | "type">;

const typeOrder: Record<BankAccount["type"], number> = {
  checking: 0,
  credit_card: 1,
  savings: 2,
};

// Numbers in a name count as numbers, as in the lists that the web app sorts.
const names = new Intl.Collator("pt-BR", { numeric: true });

export function isFirstChoice(accounts: BankAccount[]) {
  return accounts.length > 0 && accounts.every((account) => !account.reviewedAt);
}

export class AccountsService {
  constructor(
    private readonly repository: AccountsRepository,
    private readonly pluggy: PluggyService,
  ) {}

  async list(userId: string): Promise<AccountsOverview> {
    const [banks, accounts] = await Promise.all([
      this.repository.listBanks(userId),
      this.repository.listAccounts(userId),
    ]);
    const firstChoice = isFirstChoice(accounts);

    return {
      canSync: this.pluggy.isAvailableTo(userId),
      firstChoice,
      banks: banks.map(({ id, name, pluggyItemId, active, status }) => ({
        id,
        name,
        itemId: pluggyItemId,
        active,
        status,
        accounts: accounts
          .filter((account) => account.bankId === id)
          .sort(byTypeThenName)
          .map((account) => ({
            id: account.id,
            originalName: account.originalName,
            displayName: account.displayName,
            type: account.type,
            lastDigits: account.lastDigits,
            syncEnabled: account.syncEnabled,
            isNew: !firstChoice && !account.reviewedAt && !account.missingSince,
            isMissing: !!account.missingSince,
          })),
      })),
    };
  }

  // With the accounts that are off, which may still have transactions.
  async listIdsByName(userId: string) {
    const accounts = await this.repository.listAccounts(userId);
    // By ID among equal names, so that each page of a sorted list is cut from the same order.
    return accounts
      .sort(
        (first, second) =>
          names.compare(nameOf(first), nameOf(second)) || first.id.localeCompare(second.id),
      )
      .map(({ id }) => id);
  }

  async listToImport(userId: string): Promise<AccountToImport[]> {
    const [banks, accounts] = await Promise.all([
      this.repository.listBanks(userId),
      this.repository.listAccounts(userId),
    ]);
    const readable = new Set(
      banks.filter(({ active, status }) => active && status === "ok").map(({ id }) => id),
    );

    return accounts
      .filter(
        ({ bankId, syncEnabled, missingSince }) =>
          readable.has(bankId) && syncEnabled && !missingSince,
      )
      .map(({ id, pluggyAccountId, type }) => ({ id, pluggyAccountId, type }));
  }

  async update(userId: string, id: string, { displayName, syncEnabled }: AccountChoice) {
    const accounts = await this.repository.listAccounts(userId);
    const account = accounts.find((candidate) => candidate.id === id);
    if (!account) {
      throw new NotFoundError("Account not found");
    }

    // During the first choice, only confirming it counts as a decision.
    const decided = !account.reviewedAt && !isFirstChoice(accounts);

    await this.repository.updateAccount(userId, id, {
      ...(displayName !== undefined && { displayName }),
      ...(syncEnabled !== undefined && { syncEnabled }),
      ...(decided && { reviewedAt: new Date() }),
    });
  }
}

function nameOf(account: BankAccount) {
  return account.displayName ?? account.originalName;
}

function byTypeThenName(first: BankAccount, second: BankAccount) {
  return (
    typeOrder[first.type] - typeOrder[second.type] ||
    nameOf(first).localeCompare(nameOf(second), "pt-BR")
  );
}
