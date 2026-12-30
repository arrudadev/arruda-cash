import type { Database } from "@worker/platform/database/database";
import { and, asc, count, eq, isNotNull, lt, or, sql } from "drizzle-orm";
import {
  correctionOfTransaction,
  datedIn,
  inTotals,
  listedColumns,
  newestFirst,
  spent,
} from "./transactions.repository";
import { bankTransaction, transactionCorrection } from "./transactions.schema";

/** Months as `2026-12`. */
export interface Period {
  month: string;
  previousMonth: string;
  firstMonth: string;
  until: string;
}

export const biggestShown = 5;

export class OverviewRepository {
  constructor(private readonly database: Database) {}

  // One batch, so that the numbers agree with each other.
  async read(userId: string, { month, previousMonth, firstMonth, until }: Period) {
    const ofUser = eq(bankTransaction.userId, userId);
    const inMonth = datedIn(month);
    const inPrevious = datedIn(previousMonth);
    const monthOfDate = sql<string>`substr(${bankTransaction.date}, 1, 7)`;

    const [categories, [review], any, months, accounts, biggest] = await this.database.batch([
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
      this.database
        .select({
          month: monthOfDate.as("month"),
          spentCents: spent.as("month_spent"),
          count: sql<number>`count(*)`.as("month_count"),
        })
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(and(ofUser, datedIn(firstMonth, until), inTotals))
        .groupBy(monthOfDate),
      this.database
        .select({
          accountId: bankTransaction.accountId,
          spentCents: spent.as("account_spent"),
        })
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(and(ofUser, inMonth, inTotals))
        .groupBy(bankTransaction.accountId),
      this.database
        .select(listedColumns)
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(and(ofUser, inMonth, inTotals, lt(bankTransaction.amountCents, 0)))
        // Expenses are negative, so the biggest one is the lowest amount.
        .orderBy(asc(bankTransaction.amountCents), ...newestFirst)
        .limit(biggestShown),
    ]);

    return {
      categories,
      months,
      accounts,
      biggest,
      review: review?.total ?? 0,
      hasAny: any.length > 0,
    };
  }
}
