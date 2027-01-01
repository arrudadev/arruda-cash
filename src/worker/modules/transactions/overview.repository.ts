import type { Database } from "@worker/platform/database/database";
import { and, asc, count, eq, isNotNull, lt, or, sql } from "drizzle-orm";
import type { SpendingType } from "./transaction-types";
import {
  correctionOfTransaction,
  countedIn,
  inTotals,
  listedColumns,
  newestFirst,
  ofType,
  spent,
} from "./transactions.repository";
import { bankTransaction, transactionCorrection } from "./transactions.schema";

/** Months as `2026-12`. */
export interface Period {
  month: string;
  /** `undefined` when there is nothing to compare with. */
  previousMonth: string | undefined;
  historyStart: string;
  until: string;
}

export interface Shown {
  commitmentIds: string[];
  type?: SpendingType | undefined;
}

export const biggestShown = 5;

export class OverviewRepository {
  constructor(private readonly database: Database) {}

  // One batch, so that the numbers agree with each other.
  async read(
    userId: string,
    { month, previousMonth, historyStart, until }: Period,
    { commitmentIds, type }: Shown,
  ) {
    const ofUser = eq(bankTransaction.userId, userId);
    const inMonth = countedIn(month);
    const inPrevious = previousMonth ? countedIn(previousMonth) : sql`0`;
    const everyday = ofType({ type: "everyday", commitmentIds });
    const shown = type && ofType({ type, commitmentIds });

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
          everydaySpentCents:
            sql<number>`coalesce(${spent} FILTER (WHERE ${and(inMonth, everyday)}), 0)`.as(
              "everyday_current",
            ),
          everydayPreviousSpentCents:
            sql<number>`coalesce(${spent} FILTER (WHERE ${and(inPrevious, everyday)}), 0)`.as(
              "everyday_previous",
            ),
          everydayCount: sql<number>`count(*) FILTER (WHERE ${and(inMonth, everyday)})`.as(
            "everyday_current_count",
          ),
          everydayPreviousCount:
            sql<number>`count(*) FILTER (WHERE ${and(inPrevious, everyday)})`.as(
              "everyday_previous_count",
            ),
        })
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(and(ofUser, countedIn(previousMonth ?? month, month), inTotals))
        .groupBy(transactionCorrection.categoryId),
      // Of every month, as the tab of what is to review.
      this.database
        .select({ total: count() })
        .from(bankTransaction)
        .where(and(ofUser, isNotNull(bankTransaction.missingSince))),
      this.database.select({ id: bankTransaction.id }).from(bankTransaction).where(ofUser).limit(1),
      this.database
        .select({
          month: sql<string>`${bankTransaction.month}`.as("month"),
          spentCents: (shown
            ? sql<number>`coalesce(${spent} FILTER (WHERE ${shown}), 0)`
            : spent
          ).as("month_spent"),
          // Of everything, so that the history starts in the same month whatever is shown.
          count: sql<number>`count(*)`.as("month_count"),
        })
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        // The open month is there even when it is from before the history.
        .where(and(ofUser, or(countedIn(historyStart, until), inMonth), inTotals))
        .groupBy(bankTransaction.month),
      this.database
        .select({
          accountId: bankTransaction.accountId,
          spentCents: spent.as("account_spent"),
        })
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(and(ofUser, inMonth, inTotals, shown))
        .groupBy(bankTransaction.accountId),
      this.database
        .select(listedColumns)
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(and(ofUser, inMonth, inTotals, shown, lt(bankTransaction.amountCents, 0)))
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
