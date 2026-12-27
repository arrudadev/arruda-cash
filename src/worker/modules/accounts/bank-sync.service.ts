import { PluggyError, type PluggySession } from "@worker/modules/pluggy/pluggy.client";
import { PluggyUnavailableError } from "@worker/modules/pluggy/pluggy.errors";
import type { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import { NotFoundError } from "@worker/platform/http/app-error";
import { logFailure } from "@worker/platform/http/log-failure";
import type { Logger } from "@worker/platform/logger/logger";
import {
  BankAlreadyAddedError,
  BankItemExpiredError,
  BankItemNotFoundError,
  BankLimitReachedError,
} from "./accounts.errors";
import type { AccountData, AccountsRepository, Bank, BankChanges } from "./accounts.repository";
import { isFirstChoice } from "./accounts.service";
import { reconcileAccounts } from "./reconcile-accounts";

export const activeBankLimit = 20;

// Workers keeps six connections open per request, and a call that waits for one uses up its time.
const banksReadAtOnce = 6;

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

  async sync(userId: string) {
    await this.confirmChoice(userId);
    await this.readBanks(userId);
  }

  /** Synchronizing confirms the accounts chosen so far; new ones will wait for a decision. */
  async confirmChoice(userId: string) {
    this.pluggy.assertAvailableTo(userId);
    const accounts = await this.repository.listAccounts(userId);
    // A first choice with everything turned off has not been made yet.
    if (isFirstChoice(accounts) && !accounts.some((account) => account.syncEnabled)) {
      return;
    }
    await this.repository.reviewAccounts(userId, new Date());
  }

  /** Updates the active banks and their accounts. A bank that cannot be read does not stop the others. */
  async readBanks(userId: string) {
    const session = await this.pluggy.connect(userId);
    const banks = (await this.repository.listBanks(userId)).filter((bank) => bank.active);
    const reads = [];
    for (let start = 0; start < banks.length; start += banksReadAtOnce) {
      const group = banks.slice(start, start + banksReadAtOnce);
      reads.push(
        ...(await Promise.all(
          group.map(async (bank) => ({
            bank,
            result: await this.readBank(userId, session, bank),
          })),
        )),
      );
    }

    // One bank at a time, because an account may have moved from one to another.
    for (const { bank, result } of reads) {
      if (typeof result === "string") {
        await this.repository.saveBank(userId, bank.id, { status: result });
        continue;
      }
      const accounts = await this.repository.listAccounts(userId);
      await this.repository.saveBank(
        userId,
        bank.id,
        { status: "ok", syncedAt: new Date() },
        reconcileAccounts(accounts, result, bank.id),
      );
    }
  }

  private async readBank(
    userId: string,
    session: PluggySession,
    bank: Bank,
  ): Promise<AccountData[] | Exclude<Bank["status"], "ok">> {
    try {
      return (await readAccounts(session, bank.pluggyItemId)) ?? "expired";
    } catch (error) {
      if (!(error instanceof PluggyError)) {
        throw error;
      }
      // The request succeeds, so this failure is not seen anywhere else.
      logFailure(this.logger, error, { userId, bankId: bank.id });
      return error.kind === "not_found" ? "not_found" : "failed";
    }
  }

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
      throw new PluggyUnavailableError(error);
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
      // The failure of the write is the one to report, even when this lookup fails too.
      const banks = await this.repository.listBanks(userId).catch(() => {
        throw error;
      });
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
