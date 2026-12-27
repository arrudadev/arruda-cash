import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { bankAccount } from "../accounts/accounts.schema";
import { user } from "../auth/auth.schema";

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

export const bankTransaction = sqliteTable(
  "bank_transaction",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    pluggyTransactionId: text("pluggy_transaction_id").notNull(),
    /** The day it counts in, as `2026-12-31`. For an installment, it may differ from `occurredAt`. */
    date: text("date").notNull(),
    /** The instant that the bank sent, which is what Pluggy filters by. */
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" }).notNull(),
    /** Negative when it is an expense. */
    amountCents: integer("amount_cents").notNull(),
    description: text("description").notNull(),
    searchText: text("search_text").notNull(),
    installmentNumber: integer("installment_number"),
    installmentTotal: integer("installment_total"),
    firstSeenRunId: text("first_seen_run_id").notNull(),
    lastSeenRunId: text("last_seen_run_id").notNull(),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).default(now).notNull(),
    /** Since when Pluggy does not return it, while the user has not decided what to do. */
    missingSince: integer("missing_since", { mode: "timestamp_ms" }),
    /** When the user chose to keep it although Pluggy does not return it. */
    keptAt: integer("kept_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).default(now).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(now)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.accountId, table.userId],
      foreignColumns: [bankAccount.id, bankAccount.userId],
    }).onDelete("cascade"),
    uniqueIndex("bank_transaction_userId_pluggyTransactionId_idx").on(
      table.userId,
      table.pluggyTransactionId,
    ),
    index("bank_transaction_userId_date_idx").on(table.userId, table.date),
  ],
);
