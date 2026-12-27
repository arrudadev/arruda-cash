import type { Database } from "@worker/platform/database/database";
import { and, eq, exists, ne, sql } from "drizzle-orm";
import { accountSync, syncRun } from "./sync.schema";

type RunRow = typeof syncRun.$inferSelect;
type AccountRow = typeof accountSync.$inferSelect;

const runColumns = {
  runId: syncRun.runId,
  stage: syncRun.stage,
  startedAt: syncRun.startedAt,
  updatedAt: syncRun.updatedAt,
  completedAt: syncRun.completedAt,
};

const accountColumns = {
  accountId: accountSync.accountId,
  status: accountSync.status,
  pluggyAccountId: accountSync.pluggyAccountId,
  type: accountSync.type,
  readFrom: accountSync.readFrom,
};

const lastReadColumns = {
  accountId: accountSync.accountId,
  pluggyAccountId: accountSync.pluggyAccountId,
  readFrom: accountSync.readFrom,
  lastReadAt: accountSync.lastReadAt,
};

export type RunAccount = Pick<AccountRow, keyof typeof accountColumns>;
export type SyncRun = Pick<RunRow, keyof typeof runColumns> & { accounts: RunAccount[] };
export type LastRead = Pick<AccountRow, keyof typeof lastReadColumns>;
export type AccountToRead = Omit<RunAccount, "status"> & Pick<AccountRow, "lastReadAt">;

/** `lastReadAt` is when the run that read it started. */
export type AccountResult = { status: "done"; lastReadAt: Date } | { status: "failed" };

/** A message of an older run may come late, so what changes a run checks that it is still the current one. */
export class SyncRepository {
  constructor(private readonly database: Database) {}

  async findRun(userId: string): Promise<SyncRun | undefined> {
    const [[run], accounts] = await this.database.batch([
      this.database.select(runColumns).from(syncRun).where(eq(syncRun.userId, userId)),
      this.database
        .select(accountColumns)
        .from(accountSync)
        .innerJoin(
          syncRun,
          and(eq(syncRun.userId, accountSync.userId), eq(syncRun.runId, accountSync.runId)),
        )
        .where(eq(accountSync.userId, userId)),
    ]);
    return run && { ...run, accounts };
  }

  /** Two requests may replace the same `previousRunId` at once, and only one of them can start a run. */
  async startRun(
    userId: string,
    { runId, startedAt }: Pick<RunRow, "runId" | "startedAt">,
    previousRunId: string | undefined,
  ) {
    const run = { runId, stage: "banks", startedAt, updatedAt: startedAt } as const;
    const started = await this.database
      .insert(syncRun)
      .values({ ...run, userId })
      .onConflictDoUpdate({
        target: syncRun.userId,
        set: run,
        setWhere: previousRunId ? eq(syncRun.runId, previousRunId) : sql`false`,
      })
      .returning({ runId: syncRun.runId });
    return started.length > 0;
  }

  /** After the stage of the banks the accounts are being read, and one that fails must not stop the others. */
  async failRun(userId: string, runId: string) {
    await this.database
      .update(syncRun)
      .set({ stage: "failed", updatedAt: new Date() })
      .where(and(isRun(userId, runId), eq(syncRun.stage, "banks")));
  }

  /**
   * It counts as progress from its start, so that no other run starts while the step is writing. Only a step
   * with something left to do counts, or a repeated message would make a run that stopped look like it is going.
   */
  async beginStep(userId: string, runId: string, accountId?: string) {
    const hasWork =
      accountId === undefined
        ? eq(syncRun.stage, "banks")
        : and(ne(syncRun.stage, "failed"), this.isPending(userId, runId, accountId));
    const begun = await this.database
      .update(syncRun)
      .set({ updatedAt: new Date() })
      .where(and(isRun(userId, runId), hasWork))
      .returning({ runId: syncRun.runId });
    return begun.length > 0;
  }

  listLastReads(userId: string): Promise<LastRead[]> {
    return this.database
      .select(lastReadColumns)
      .from(accountSync)
      .where(eq(accountSync.userId, userId));
  }

  /** The banks may be read again after some account of the run ended, and that one must stay as it is. */
  async saveAccounts(userId: string, runId: string, accounts: AccountToRead[]) {
    // One parameter for all of them, because D1 accepts 100 parameters in each statement.
    const rows = JSON.stringify(
      accounts.map((account) => ({ ...account, lastReadAt: account.lastReadAt?.getTime() })),
    );

    await this.database
      .insert(accountSync)
      // In the order of the columns of the table.
      .select(sql`
          SELECT
            value ->> 'accountId', ${userId}, ${runId}, 'pending', value ->> 'pluggyAccountId',
            value ->> 'type', value ->> 'readFrom', value ->> 'lastReadAt'
          FROM json_each(${rows})
          WHERE EXISTS (
            SELECT 1 FROM sync_run
            WHERE user_id = ${userId} AND run_id = ${runId} AND stage = 'banks'
          )
        `)
      .onConflictDoUpdate({
        target: [accountSync.accountId, accountSync.userId],
        set: {
          runId: sql`excluded.run_id`,
          status: sql`excluded.status`,
          pluggyAccountId: sql`excluded.pluggy_account_id`,
          type: sql`excluded.type`,
          readFrom: sql`excluded.read_from`,
          lastReadAt: sql`excluded.last_read_at`,
        },
        setWhere: ne(accountSync.runId, runId),
      });
  }

  async endBanks(userId: string, runId: string) {
    await this.database
      .update(syncRun)
      .set({ stage: "accounts", ...this.progress(userId, runId) })
      .where(and(isRun(userId, runId), eq(syncRun.stage, "banks")));
  }

  async settleAccount(userId: string, runId: string, accountId: string, result: AccountResult) {
    await this.database.batch([
      // Before the account, because it depends on the account being pending.
      this.database
        .update(syncRun)
        .set(this.progress(userId, runId, accountId))
        .where(
          and(
            isRun(userId, runId),
            // Before that, the run may still fail, and `endBanks` sees the accounts that ended.
            eq(syncRun.stage, "accounts"),
            this.isPending(userId, runId, accountId),
          ),
        ),
      this.database
        .update(accountSync)
        .set(result)
        .where(pendingAccount(userId, runId, accountId)),
    ]);
  }

  private isPending(userId: string, runId: string, accountId: string) {
    const pending = pendingAccount(userId, runId, accountId);
    return exists(this.database.select().from(accountSync).where(pending));
  }

  // Accounts end in any order, so each one checks whether it is the last.
  private progress(userId: string, runId: string, settledAccountId = "") {
    const now = new Date();
    return {
      updatedAt: now,
      completedAt: sql`CASE
        WHEN EXISTS (
          SELECT 1 FROM account_sync
          WHERE user_id = ${userId} AND run_id = ${runId} AND status = 'pending'
            AND account_id <> ${settledAccountId}
        ) THEN ${syncRun.completedAt}
        ELSE ${now.getTime()}
      END`,
    };
  }
}

function pendingAccount(userId: string, runId: string, accountId: string) {
  return and(
    eq(accountSync.accountId, accountId),
    eq(accountSync.userId, userId),
    eq(accountSync.runId, runId),
    eq(accountSync.status, "pending"),
  );
}

function isRun(userId: string, runId: string) {
  return and(eq(syncRun.userId, userId), eq(syncRun.runId, runId));
}
