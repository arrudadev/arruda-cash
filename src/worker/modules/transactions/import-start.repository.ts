import type { Database } from "@worker/platform/database/database";
import { and, count, eq, lt, sql } from "drizzle-orm";
import { bankTransaction, importStart } from "./transactions.schema";

/** The first day that is imported, as `2026-12-01`, or an empty text, which every day comes after. */
export function firstImportedDay(userId: string) {
  return sql`coalesce((SELECT month || '-01' FROM ${importStart} WHERE user_id = ${userId}), '')`;
}

export class ImportStartRepository {
  constructor(private readonly database: Database) {}

  async find(userId: string) {
    const [found] = await this.database
      .select({ month: importStart.month })
      .from(importStart)
      .where(eq(importStart.userId, userId));
    return found?.month;
  }

  async countBefore(userId: string, month: string) {
    const [result] = await this.database
      .select({ total: count() })
      .from(bankTransaction)
      .where(before(userId, month));
    return result?.total ?? 0;
  }

  /** Returns how many transactions it deleted. */
  async save(userId: string, month: string) {
    // The month goes first, so that no page of a synchronization is saved between the two.
    const [, removed] = await this.database.batch([
      this.database
        .insert(importStart)
        .values({ userId, month })
        .onConflictDoUpdate({ target: importStart.userId, set: { month } }),
      this.database
        .delete(bankTransaction)
        .where(before(userId, month))
        .returning({ id: bankTransaction.id }),
    ]);
    return removed.length;
  }
}

// One that the user moved across the start stays. Moved to a month that is kept, it is wanted there. Moved to one
// before, the bank may still send it, and it would come back in the month of its date.
function before(userId: string, month: string) {
  return and(
    eq(bankTransaction.userId, userId),
    lt(bankTransaction.date, `${month}-01`),
    lt(bankTransaction.month, month),
  );
}
