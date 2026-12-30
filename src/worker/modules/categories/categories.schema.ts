import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { user } from "../auth/auth.schema";
import { categoryColors } from "./category-colors";

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

export const category = sqliteTable(
  "category",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The name without what does not tell two categories apart, such as case. */
    nameKey: text("name_key").notNull(),
    color: text("color", { enum: categoryColors }).notNull(),
    /** Whether what is in it is left out of the everyday spending. */
    commitment: integer("commitment", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).default(now).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(now)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("category_userId_nameKey_idx").on(table.userId, table.nameKey),
    // What references a category references both columns, so that it cannot point at one of another user.
    uniqueIndex("category_id_userId_idx").on(table.id, table.userId),
  ],
);
