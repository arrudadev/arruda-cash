import type { AccountsService } from "@worker/modules/accounts/accounts.service";
import type { BankSyncService } from "@worker/modules/accounts/bank-sync.service";
import type { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import type { TransactionImportService } from "@worker/modules/transactions/transaction-import.service";
import { logFailure } from "@worker/platform/http/log-failure";
import type { Logger } from "@worker/platform/logger/logger";
import { firstDayToRead } from "./read-period";
import type { SyncMessage } from "./sync.messages";
import type { SyncRepository, SyncRun } from "./sync.repository";

// Counted from the start of a step. With 20 banks and every call to Pluggy running out of time, the slowest
// one takes about two minutes, so it is over before another run may start.
const interruptedAfterMs = 5 * 60 * 1000;

const messagesPerBatch = 100;

export interface SyncStatus {
  /** `interrupted` is a run that stopped before the end, and then another one may start. */
  state: "idle" | "running" | "finished" | "failed" | "interrupted";
  /** When a run last got to the end, even if some account failed in it. */
  lastCompletedAt: string | null;
  /** Only final when the run is not running. */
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

/** The queue may deliver a message more than once and in any order, so every step can be repeated. */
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

  async process(message: SyncMessage) {
    const { userId, runId } = message;
    const { repository, transactions, queue } = this.dependencies;
    const ofAccount = message.type === "banks" ? undefined : message.accountId;
    if (!(await repository.beginStep(userId, runId, ofAccount))) {
      return;
    }
    const run = await repository.findRun(userId);
    if (run?.runId !== runId) {
      return;
    }
    if (message.type === "banks") {
      await this.readBanks(userId, run);
      return;
    }

    const account = run.accounts.find(({ accountId }) => accountId === message.accountId);
    if (account?.status !== "pending") {
      return;
    }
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
    await queue.send(
      next === null
        ? { type: "finish", runId, userId, accountId }
        : { type: "page", runId, userId, accountId, after: next },
    );
  }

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
        const last = lastReads.find((read) => read.accountId === id);
        // Another ID in Pluggy is another connection, of which nothing was read yet.
        const lastReadAt = last?.pluggyAccountId === pluggyAccountId ? last.lastReadAt : null;
        // A first read that did not end may have saved with new IDs what was already there. Starting on a
        // later day would leave what is before it duplicated.
        const readFrom =
          last && !last.lastReadAt ? last.readFrom : firstDayToRead(startedAt, lastReadAt);
        return { accountId: id, pluggyAccountId, type, readFrom, lastReadAt };
      }),
    );

    const saved = await repository.findRun(userId);
    if (saved?.runId !== runId) {
      return;
    }
    const pending = saved.accounts.filter(({ status }) => status === "pending");
    for (let start = 0; start < pending.length; start += messagesPerBatch) {
      await queue.sendBatch(
        pending.slice(start, start + messagesPerBatch).map(({ accountId }) => ({
          body: { type: "page", runId, userId, accountId, after: null },
        })),
      );
    }
    // Only after sending, because from here on a repeated message does nothing and cannot fail the run.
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
