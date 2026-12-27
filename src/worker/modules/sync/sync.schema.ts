import { foreignKey, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { bankAccount } from "../accounts/accounts.schema";
import { user } from "../auth/auth.schema";

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

/** The last synchronization of each user, which may still be running. */
export const syncRun = sqliteTable("sync_run", {
  userId: userId().primaryKey(),
  runId: text("run_id").notNull(),
  stage: text("stage", { enum: ["banks", "accounts", "failed"] }).notNull(),
  startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
  /** When a step last started or ended. A run that stopped is known by it. */
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  /** When a run last got to the end, which may have been one before this. */
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
});

/** The last run that included each account. */
export const accountSync = sqliteTable(
  "account_sync",
  {
    accountId: text("account_id").notNull(),
    userId: userId(),
    runId: text("run_id").notNull(),
    status: text("status", { enum: ["pending", "done", "failed"] }).notNull(),
    // A run reads the same thing until it ends, even if the account changes meanwhile.
    pluggyAccountId: text("pluggy_account_id").notNull(),
    type: text("type", { enum: ["checking", "savings", "credit_card"] }).notNull(),
    /** The first day of the period, as `2026-12-31`. */
    readFrom: text("read_from").notNull(),
    /** When the run that last read all of this `pluggyAccountId` started. */
    lastReadAt: integer("last_read_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    primaryKey({ columns: [table.accountId, table.userId] }),
    foreignKey({
      columns: [table.accountId, table.userId],
      foreignColumns: [bankAccount.id, bankAccount.userId],
    }).onDelete("cascade"),
    index("account_sync_userId_runId_idx").on(table.userId, table.runId),
  ],
);
