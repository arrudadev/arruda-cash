import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "../auth/auth.schema";
import { commitmentKinds } from "./commitment-kinds";

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

/**
 * A fixed bill or a subscription that the user typed, with an estimate of what it costs each month. It has one row for
 * all its months, so editing it changes the past ones too.
 */
export const commitment = sqliteTable(
  "commitment",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: commitmentKinds }).notNull(),
    name: text("name").notNull(),
    amountCents: integer("amount_cents").notNull(),
    dueDay: integer("due_day"),
    /** The first month it counts in, as `2027-01`. */
    startMonth: text("start_month").notNull(),
    /** The last month it counts in. Without one, it has no end. */
    endMonth: text("end_month"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).default(now).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(now)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check("commitment_amountCents_check", sql`${table.amountCents} > 0`),
    check("commitment_dueDay_check", sql`${table.dueDay} BETWEEN 1 AND 31`),
    check("commitment_endMonth_check", sql`${table.endMonth} >= ${table.startMonth}`),
    index("commitment_userId_startMonth_idx").on(table.userId, table.startMonth),
  ],
);
