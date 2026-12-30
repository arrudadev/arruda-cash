import type { Database } from "@worker/platform/database/database";
import { and, count, eq, isNotNull, or, sql } from "drizzle-orm";
import { correctionOfTransaction, datedIn, inTotals, spent } from "./transactions.repository";
import { bankTransaction, transactionCorrection } from "./transactions.schema";

export class OverviewRepository {
  constructor(private readonly database: Database) {}

  // One batch, so that the numbers agree with each other.
  async read(userId: string, month: string, previousMonth: string) {
    const ofUser = eq(bankTransaction.userId, userId);
    const inMonth = datedIn(month);
    const inPrevious = datedIn(previousMonth);

    const [categories, [review], any] = await this.database.batch([
      this.database
        .select({
          categoryId: transactionCorrection.categoryId,
          // Named, because D1 answers a batch by column name, and the two months are the same SQL.
          spentCents: sql<number>`coalesce(${spent} FILTER (WHERE ${inMonth}), 0)`.as("current"),
          previousSpentCents: sql<number>`coalesce(${spent} FILTER (WHERE ${inPrevious}), 0)`.as(
            "previous",
          ),
          count: sql<number>`count(*) FILTER (WHERE ${inMonth})`.as("current_count"),
          previousCount: sql<number>`count(*) FILTER (WHERE ${inPrevious})`.as("previous_count"),
        })
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(and(ofUser, or(inMonth, inPrevious), inTotals))
        .groupBy(transactionCorrection.categoryId),
      // Of every month, as the tab of what is to review.
      this.database
        .select({ total: count() })
        .from(bankTransaction)
        .where(and(ofUser, isNotNull(bankTransaction.missingSince))),
      this.database.select({ id: bankTransaction.id }).from(bankTransaction).where(ofUser).limit(1),
    ]);

    return { categories, review: review?.total ?? 0, hasAny: any.length > 0 };
  }
}
