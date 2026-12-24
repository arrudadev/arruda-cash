import { PluggyError, type PluggySession } from "@worker/modules/pluggy/pluggy.client";
import { PluggyUnavailableError } from "@worker/modules/pluggy/pluggy.errors";
import type { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import { NotFoundError } from "@worker/platform/http/app-error";
import type { Logger } from "@worker/platform/logger/logger";
import {
  BankAlreadyAddedError,
  BankItemExpiredError,
  BankItemNotFoundError,
  BankLimitReachedError,
} from "./accounts.errors";
import type { AccountData, AccountsRepository, Bank, BankChanges } from "./accounts.repository";
import { reconcileAccounts } from "./reconcile-accounts";

export const activeBankLimit = 20;

export interface NewBankInput {
  name: string;
  itemId: string;
}

export interface BankEdit {
  name?: string | undefined;
  itemId?: string | undefined;
  active?: boolean | undefined;
}

export class BankSyncService {
  constructor(
    private readonly repository: AccountsRepository,
    private readonly pluggy: PluggyService,
    private readonly logger: Logger,
  ) {}

  async addBank(userId: string, { name, itemId }: NewBankInput) {
    this.pluggy.assertAvailableTo(userId);
    const banks = await this.repository.listBanks(userId);
    assertNotAdded(banks, itemId);
    assertRoomForActiveBank(banks);

    const received = await this.readConnection(userId, itemId);
    const id = crypto.randomUUID();
    const changes = reconcileAccounts(await this.repository.listAccounts(userId), received, id);

    await this.unlessAddedMeanwhile(userId, id, itemId, () =>
      this.repository.createBank(
        userId,
        { id, name, pluggyItemId: itemId, syncedAt: new Date() },
        changes,
      ),
    );
  }

  async editBank(userId: string, id: string, { name, itemId, active }: BankEdit) {
    const banks = await this.repository.listBanks(userId);
    const bank = banks.find((candidate) => candidate.id === id);
    if (!bank) {
      throw new NotFoundError("Bank not found");
    }
    if (active && !bank.active) {
      assertRoomForActiveBank(banks);
    }
    const changes: BankChanges = {
      ...(name !== undefined && { name }),
      ...(active !== undefined && { active }),
    };

    if (itemId === undefined || itemId === bank.pluggyItemId) {
      await this.repository.saveBank(userId, id, changes);
      return;
    }

    this.pluggy.assertAvailableTo(userId);
    assertNotAdded(banks, itemId);
    const received = await this.readConnection(userId, itemId);
    const accounts = reconcileAccounts(await this.repository.listAccounts(userId), received, id);

    await this.unlessAddedMeanwhile(userId, id, itemId, () =>
      this.repository.saveBank(
        userId,
        id,
        { ...changes, pluggyItemId: itemId, status: "ok", syncedAt: new Date() },
        accounts,
      ),
    );
  }

  /** The accounts of a connection that is being added, which has to be usable. */
  private async readConnection(userId: string, itemId: string) {
    const session = await this.pluggy.connect(userId);
    try {
      const accounts = await readAccounts(session, itemId);
      if (!accounts) {
        throw new BankItemExpiredError();
      }
      return accounts;
    } catch (error) {
      if (!(error instanceof PluggyError)) {
        throw error;
      }
      if (error.kind === "not_found") {
        throw new BankItemNotFoundError();
      }
      this.logger.warn({ userId, kind: error.kind, error }, "Pluggy request failed");
      throw new PluggyUnavailableError();
    }
  }

  // Another request may add the same connection while Pluggy is being read, and then the write fails.
  private async unlessAddedMeanwhile(
    userId: string,
    bankId: string,
    itemId: string,
    write: () => Promise<unknown>,
  ) {
    try {
      await write();
    } catch (error) {
      const banks = await this.repository.listBanks(userId);
      assertNotAdded(
        banks.filter((bank) => bank.id !== bankId),
        itemId,
      );
      throw error;
    }
  }
}

/** `undefined` when the authorization has expired, and then the lists of Pluggy are not to be trusted. */
async function readAccounts(
  session: PluggySession,
  itemId: string,
): Promise<AccountData[] | undefined> {
  const { state } = await session.getItem(itemId);
  if (state === "expired") {
    return undefined;
  }
  const accounts = await session.listAccounts(itemId);
  return accounts.map(({ id, type, name, lastDigits }) => ({
    pluggyAccountId: id,
    type,
    originalName: name,
    lastDigits,
  }));
}

function assertNotAdded(banks: Bank[], itemId: string) {
  if (banks.some((bank) => bank.pluggyItemId === itemId)) {
    throw new BankAlreadyAddedError();
  }
}

function assertRoomForActiveBank(banks: Bank[]) {
  if (banks.filter((bank) => bank.active).length >= activeBankLimit) {
    throw new BankLimitReachedError();
  }
}
