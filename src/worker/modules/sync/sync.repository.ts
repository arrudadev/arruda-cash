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
  lastReadAt: accountSync.lastReadAt,
};

export type RunAccount = Pick<AccountRow, keyof typeof accountColumns>;
export type SyncRun = Pick<RunRow, keyof typeof runColumns> & { accounts: RunAccount[] };
export type LastRead = Pick<AccountRow, keyof typeof lastReadColumns>;
export type AccountToRead = Omit<RunAccount, "status"> & Pick<AccountRow, "lastReadAt">;

/** `lastReadAt` is when the run that read it started. */
export type AccountResult = { status: "done"; lastReadAt: Date } | { status: "failed" };

/** What changes a run does nothing when it is not the current one of the user. */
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

  /** It does not start when the current run is no longer `previousRunId`. */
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

  /** It does nothing after the stage of the banks, when only an account can fail. */
  async failRun(userId: string, runId: string) {
    await this.database
      .update(syncRun)
      .set({ stage: "failed", updatedAt: new Date() })
      .where(and(isRun(userId, runId), eq(syncRun.stage, "banks")));
  }

  /**
   * Whether the step may go on. It counts as progress from its start, so that no other run takes the place of
   * this one while the step is writing.
   */
  async beginStep(userId: string, runId: string) {
    const begun = await this.database
      .update(syncRun)
      .set({ updatedAt: new Date() })
      .where(and(isRun(userId, runId), ne(syncRun.stage, "failed")))
      .returning({ runId: syncRun.runId });
    return begun.length > 0;
  }

  listLastReads(userId: string): Promise<LastRead[]> {
    return this.database
      .select(lastReadColumns)
      .from(accountSync)
      .where(eq(accountSync.userId, userId));
  }

  /** It does nothing after the stage of the banks, nor to an account that the run already has. */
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

  /** It does nothing if the account is not pending. */
  async settleAccount(userId: string, runId: string, accountId: string, result: AccountResult) {
    const pendingAccount = and(
      eq(accountSync.accountId, accountId),
      eq(accountSync.userId, userId),
      eq(accountSync.runId, runId),
      eq(accountSync.status, "pending"),
    );

    await this.database.batch([
      // Before the account, whose status tells whether there is anything to record.
      this.database
        .update(syncRun)
        .set(this.progress(userId, runId, accountId))
        .where(
          and(
            isRun(userId, runId),
            // Before that, the run may still fail, and `endBanks` sees the accounts that ended.
            eq(syncRun.stage, "accounts"),
            exists(this.database.select().from(accountSync).where(pendingAccount)),
          ),
        ),
      this.database.update(accountSync).set(result).where(pendingAccount),
    ]);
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

function isRun(userId: string, runId: string) {
  return and(eq(syncRun.userId, userId), eq(syncRun.runId, runId));
}
