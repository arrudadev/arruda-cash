import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { user } from "../auth/auth.schema";

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).default(now).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .default(now)
    .$onUpdate(() => new Date())
    .notNull(),
};

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const bank = sqliteTable(
  "bank",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    name: text("name").notNull(),
    pluggyItemId: text("pluggy_item_id").notNull(),
    active: integer("active", { mode: "boolean" }).default(true).notNull(),
    status: text("status", { enum: ["ok", "expired", "not_found", "failed"] })
      .default("ok")
      .notNull(),
    syncedAt: integer("synced_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("bank_userId_pluggyItemId_idx").on(table.userId, table.pluggyItemId),
    // The accounts reference both columns, so that one cannot point at the bank of another user.
    uniqueIndex("bank_id_userId_idx").on(table.id, table.userId),
  ],
);

export const bankAccount = sqliteTable(
  "bank_account",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: userId(),
    bankId: text("bank_id").notNull(),
    pluggyAccountId: text("pluggy_account_id").notNull(),
    type: text("type", { enum: ["checking", "savings", "credit_card"] }).notNull(),
    originalName: text("original_name").notNull(),
    displayName: text("display_name"),
    lastDigits: text("last_digits"),
    syncEnabled: integer("sync_enabled", { mode: "boolean" }).default(false).notNull(),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
    missingSince: integer("missing_since", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (table) => [
    foreignKey({
      columns: [table.bankId, table.userId],
      foreignColumns: [bank.id, bank.userId],
    }).onDelete("cascade"),
    uniqueIndex("bank_account_userId_pluggyAccountId_idx").on(table.userId, table.pluggyAccountId),
    index("bank_account_bankId_idx").on(table.bankId),
    // The transactions reference both columns, so that one cannot point at the account of another user.
    uniqueIndex("bank_account_id_userId_idx").on(table.id, table.userId),
  ],
);
