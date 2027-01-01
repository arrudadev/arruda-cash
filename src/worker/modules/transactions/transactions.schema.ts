import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { bankAccount } from "../accounts/accounts.schema";
import { user } from "../auth/auth.schema";
import { category } from "../categories/categories.schema";
import { ignoredReasons } from "./ignored-reasons";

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
    /** Its day, as `2026-12-31`. For an installment, it may differ from `occurredAt`. */
    date: text("date").notNull(),
    /** The instant that the bank sent, which is what Pluggy filters by. */
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" }).notNull(),
    /** Negative when it is an expense. */
    amountCents: integer("amount_cents").notNull(),
    description: text("description").notNull(),
    searchText: text("search_text").notNull(),
    /** The words of the description, in the format of `toMatchText`, which the rules are compared with. */
    matchText: text("match_text").notNull().default(""),
    /** How the user calls it, apart from `description`, which Pluggy sends and the sync and the rules compare. */
    ownDescription: text("own_description"),
    /** `ownDescription` in the format of `toSearchText`. */
    ownSearchText: text("own_search_text"),
    /** The month the user moved it to, as `2026-12`, apart from `date`, which the sync writes. */
    ownMonth: text("own_month"),
    /** The month it counts in. Generated, so that the queries of a month have a column to index. */
    month: text("month").generatedAlwaysAs(sql`coalesce(own_month, substr(date, 1, 7))`, {
      mode: "virtual",
    }),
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
    index("bank_transaction_userId_month_idx").on(table.userId, table.month),
    // What references a transaction references both columns, so that it cannot point at one of another user.
    uniqueIndex("bank_transaction_id_userId_idx").on(table.id, table.userId),
  ],
);

/** The month from which a user wants to have transactions. Without a row, it is everything that the banks send. */
export const importStart = sqliteTable("import_start", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** As `2026-12`. */
  month: text("month").notNull(),
});

/** Gives what is imported the category, or the reason not to count, of the transactions it matches. */
export const transactionRule = sqliteTable(
  "transaction_rule",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    matchText: text("match_text").notNull(),
    categoryId: text("category_id"),
    ignoredReason: text("ignored_reason", { enum: ignoredReasons }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).default(now).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(now)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    // Without `onDelete`, so that a category in use cannot take its rules with it.
    foreignKey({
      columns: [table.categoryId, table.userId],
      foreignColumns: [category.id, category.userId],
    }),
    check(
      "transaction_rule_category_or_reason_check",
      sql`(${table.categoryId} IS NULL) <> (${table.ignoredReason} IS NULL)`,
    ),
    uniqueIndex("transaction_rule_userId_matchText_idx").on(table.userId, table.matchText),
    // What references a rule references both columns, so that it cannot point at one of another user.
    uniqueIndex("transaction_rule_id_userId_idx").on(table.id, table.userId),
  ],
);

/**
 * The category or the reason not to count of a transaction, apart from what Pluggy sent, so that importing never
 * overwrites it. The user says it, or a rule does.
 */
export const transactionCorrection = sqliteTable(
  "transaction_correction",
  {
    transactionId: text("transaction_id").primaryKey(),
    userId: text("user_id").notNull(),
    categoryId: text("category_id"),
    /** Why it does not count in the totals. */
    ignoredReason: text("ignored_reason", { enum: ignoredReasons }),
    /** What the user says is never changed by a rule. */
    source: text("source", { enum: ["user", "rule"] })
      .notNull()
      .default("user"),
    /** The rule that did it, while it exists. */
    ruleId: text("rule_id"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).default(now).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(now)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.transactionId, table.userId],
      foreignColumns: [bankTransaction.id, bankTransaction.userId],
    }).onDelete("cascade"),
    // Without `onDelete`, so that a category in use cannot take its corrections with it.
    foreignKey({
      columns: [table.categoryId, table.userId],
      foreignColumns: [category.id, category.userId],
    }),
    // Without `onDelete`, which would clear `userId` too. Deleting a rule clears its ID first.
    foreignKey({
      columns: [table.ruleId, table.userId],
      foreignColumns: [transactionRule.id, transactionRule.userId],
    }),
    // With neither, the user chose to have no category, which a rule does not change.
    check(
      "transaction_correction_category_or_reason_check",
      sql`(${table.categoryId} IS NULL OR ${table.ignoredReason} IS NULL) AND (${table.categoryId} IS NOT NULL OR ${table.ignoredReason} IS NOT NULL OR ${table.source} = 'user')`,
    ),
    index("transaction_correction_userId_categoryId_idx").on(table.userId, table.categoryId),
    index("transaction_correction_userId_ruleId_idx").on(table.userId, table.ruleId),
  ],
);
