import type { AccountsService } from "@worker/modules/accounts/accounts.service";
import type { BankSyncService } from "@worker/modules/accounts/bank-sync.service";
import type { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import type { TransactionImportService } from "@worker/modules/transactions/transaction-import.service";
import { logFailure } from "@worker/platform/http/log-failure";
import type { Logger } from "@worker/platform/logger/logger";
import { firstDayToRead } from "./read-period";
import type { SyncMessage } from "./sync.messages";
import type { SyncRepository, SyncRun } from "./sync.repository";

// More than the slowest step takes, with every call to Pluggy running out of time.
const interruptedAfterMs = 5 * 60 * 1000;

export interface SyncStatus {
  /** `interrupted` is a run that stopped before the end, and then another one may start. */
  state: "idle" | "running" | "finished" | "failed" | "interrupted";
  /** When a run last got to the end, even if some account failed in it. */
  lastCompletedAt: string | null;
  /** How many transactions the last run added. It is only final when the run is not running. */
  added: number;
  failedAccountIds: string[];
}

interface SyncServiceDependencies {
  repository: SyncRepository;
  pluggy: PluggyService;
  accounts: AccountsService;
  banks: BankSyncService;
  transactions: TransactionImportService;
  queue: Pick<Queue<SyncMessage>, "send" | "sendBatch">;
  logger: Logger;
}

/**
 * A run is one message that reads the banks and then, for each account, one for each page and one to finish.
 * The queue may deliver any of them more than once and in any order, so every step can be repeated.
 */
export class SyncService {
  constructor(private readonly dependencies: SyncServiceDependencies) {}

  async getStatus(userId: string): Promise<SyncStatus> {
    const { repository, transactions } = this.dependencies;
    const run = await repository.findRun(userId);
    if (!run) {
      return { state: "idle", lastCompletedAt: null, added: 0, failedAccountIds: [] };
    }
    return {
      state: stateOf(run),
      lastCompletedAt: run.completedAt?.toISOString() ?? null,
      added: await transactions.countNew(userId, run.runId),
      failedAccountIds: run.accounts
        .filter(({ status }) => status === "failed")
        .map(({ accountId }) => accountId),
    };
  }

  /** Starts a run, unless there is one running. Returns the status of the one that is. */
  async start(userId: string): Promise<SyncStatus> {
    const { repository, pluggy, banks, queue, logger } = this.dependencies;
    pluggy.assertAvailableTo(userId);

    const current = await repository.findRun(userId);
    if (current && stateOf(current) === "running") {
      return this.getStatus(userId);
    }

    await banks.confirmChoice(userId);
    const runId = crypto.randomUUID();
    // Of two requests at the same time, only one replaces the current run.
    if (await repository.startRun(userId, { runId, startedAt: new Date() }, current?.runId)) {
      try {
        await queue.send({ type: "banks", runId, userId });
      } catch (error) {
        await repository.failRun(userId, runId).catch((failure) => {
          logFailure(logger, failure, { userId });
        });
        throw error;
      }
    }
    return this.getStatus(userId);
  }

  /** Does the step of a message. It does nothing for a run that is over or was replaced. */
  async process(message: SyncMessage) {
    const { userId, runId } = message;
    const run = await this.dependencies.repository.findRun(userId);
    if (run?.runId !== runId || run.stage === "failed") {
      return;
    }
    if (message.type === "banks") {
      if (run.stage === "banks") {
        await this.readBanks(userId, run);
      }
      return;
    }

    const account = run.accounts.find(({ accountId }) => accountId === message.accountId);
    if (account?.status !== "pending") {
      return;
    }
    const { repository, transactions, queue } = this.dependencies;
    const { accountId, pluggyAccountId, type, readFrom: from } = account;

    if (message.type === "finish") {
      await transactions.finish(userId, { id: accountId }, { runId, from });
      await repository.settleAccount(userId, runId, accountId, {
        status: "done",
        lastReadAt: run.startedAt,
      });
      return;
    }

    const next = await transactions.importPage(
      userId,
      { id: accountId, pluggyAccountId, type },
      { runId, from, after: message.after },
    );
    await repository.touchRun(userId, runId);
    await queue.send(
      next === null
        ? { type: "finish", runId, userId, accountId }
        : { type: "page", runId, userId, accountId, after: next },
    );
  }

  /** Gives up the step of a message: without the banks the run fails, and otherwise only the account. */
  async fail(message: SyncMessage) {
    const { repository } = this.dependencies;
    const { userId, runId } = message;
    if (message.type === "banks") {
      await repository.failRun(userId, runId);
      return;
    }
    await repository.settleAccount(userId, runId, message.accountId, { status: "failed" });
  }

  private async readBanks(userId: string, { runId, startedAt }: SyncRun) {
    const { repository, accounts, banks, queue } = this.dependencies;

    await banks.readBanks(userId);
    const lastReads = await repository.listLastReads(userId);
    const toImport = await accounts.listToImport(userId);
    await repository.saveAccounts(
      userId,
      runId,
      toImport.map(({ id, pluggyAccountId, type }) => {
        // Another ID in Pluggy is another connection, of which nothing was read yet.
        const lastRead = lastReads.find(
          (read) => read.accountId === id && read.pluggyAccountId === pluggyAccountId,
        );
        const lastReadAt = lastRead?.lastReadAt ?? null;
        const readFrom = firstDayToRead(startedAt, lastReadAt);
        return { accountId: id, pluggyAccountId, type, readFrom, lastReadAt };
      }),
    );

    const saved = await repository.findRun(userId);
    const pending = saved?.accounts.filter(({ status }) => status === "pending") ?? [];
    if (saved?.runId === runId && pending.length > 0) {
      await queue.sendBatch(
        pending.map(({ accountId }) => ({
          body: { type: "page", runId, userId, accountId, after: null },
        })),
      );
    }
    // Only after sending: until then this message has to be done again, and after it a repeated one must not
    // fail a run that is going.
    await repository.endBanks(userId, runId);
  }
}

function stateOf({ stage, accounts, updatedAt }: SyncRun): SyncStatus["state"] {
  if (stage === "failed") {
    return "failed";
  }
  if (stage === "accounts" && !accounts.some(({ status }) => status === "pending")) {
    return "finished";
  }
  return Date.now() - updatedAt.getTime() >= interruptedAfterMs ? "interrupted" : "running";
}
