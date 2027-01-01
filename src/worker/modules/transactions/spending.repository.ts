import type { Database } from "@worker/platform/database/database";
import { and, asc, count, eq, type SQL, sql } from "drizzle-orm";
import {
  correctionOfTransaction,
  countedIn,
  described,
  inCategory,
  inTotals,
  listedColumns,
  newestFirst,
  ofType,
  spent,
  type TypeFilter,
} from "./transactions.repository";
import { bankTransaction, transactionCorrection } from "./transactions.schema";

export interface SpendingFilter {
  /** As `2026-12`, and so is `to`. */
  from: string;
  to: string;
  accountId?: string | undefined;
  /** The ID of a category, or `none` for what has no category. */
  category?: string | undefined;
  typeFilter?: TypeFilter | undefined;
}

export type SpendingGroup = "month" | "category" | "account";

export interface SpendingListQuery {
  /** In the format of `toSearchText`. */
  searchText?: string | undefined;
  order: "newest" | "biggest";
  limit: number;
  offset: number;
}

const groupColumns = {
  month: bankTransaction.month,
  category: transactionCorrection.categoryId,
  account: bankTransaction.accountId,
};

export class SpendingRepository {
  constructor(private readonly database: Database) {}

  /** The first month with something that counts, or `undefined` without anything. */
  async firstMonth(userId: string) {
    const [result] = await this.database
      .select({ month: sql<string | null>`min(${bankTransaction.month})` })
      .from(bankTransaction)
      .leftJoin(transactionCorrection, correctionOfTransaction)
      .where(and(eq(bankTransaction.userId, userId), inTotals));
    return result?.month ?? undefined;
  }

  totals(userId: string, filter: SpendingFilter, group: SpendingGroup) {
    const column = groupColumns[group];
    return this.database
      .select({
        key: sql<string | null>`${column}`,
        spentCents: spent.as("group_spent"),
        count: count(),
      })
      .from(bankTransaction)
      .leftJoin(transactionCorrection, correctionOfTransaction)
      .where(matching(userId, filter))
      .groupBy(column);
  }

  async totalsByType(userId: string, filter: SpendingFilter, commitmentIds: string[]) {
    const fixed = ofType({ type: "commitments", commitmentIds });
    const variable = ofType({ type: "everyday", commitmentIds });
    // Named, because D1 answers by column name, and the two of each pair are alike.
    const [result] = await this.database
      .select({
        fixedCents: sql<number>`coalesce(${spent} FILTER (WHERE ${fixed}), 0)`.as("fixed_spent"),
        fixedCount: sql<number>`count(*) FILTER (WHERE ${fixed})`.as("fixed_count"),
        variableCents: sql<number>`coalesce(${spent} FILTER (WHERE ${variable}), 0)`.as(
          "variable_spent",
        ),
        variableCount: sql<number>`count(*) FILTER (WHERE ${variable})`.as("variable_count"),
      })
      .from(bankTransaction)
      .leftJoin(transactionCorrection, correctionOfTransaction)
      .where(matching(userId, filter));
    return result ?? { fixedCents: 0, fixedCount: 0, variableCents: 0, variableCount: 0 };
  }

  // One batch, so that the page and the total of everything found agree with each other.
  async list(
    userId: string,
    filter: SpendingFilter,
    commitmentIds: string[],
    { searchText, order, limit, offset }: SpendingListQuery,
  ) {
    const found = and(matching(userId, filter), searchText ? described(searchText) : undefined);
    // Expenses are negative, so the biggest one is the lowest amount.
    const ordering: SQL[] =
      order === "biggest" ? [asc(bankTransaction.amountCents), ...newestFirst] : newestFirst;

    const [items, [summary]] = await this.database.batch([
      this.database
        .select({
          ...listedColumns,
          month: sql<string>`${bankTransaction.month}`,
          fixed: sql<number>`${ofType({ type: "commitments", commitmentIds })}`.as("is_fixed"),
        })
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(found)
        .orderBy(...ordering)
        .limit(limit)
        .offset(offset),
      this.database
        .select({
          count: count(),
          spentCents: sql<number>`coalesce(${spent}, 0)`,
        })
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(found),
    ]);

    return { items, count: summary?.count ?? 0, spentCents: summary?.spentCents ?? 0 };
  }
}

function matching(userId: string, { from, to, accountId, category, typeFilter }: SpendingFilter) {
  return and(
    eq(bankTransaction.userId, userId),
    countedIn(from, to),
    inTotals,
    accountId ? eq(bankTransaction.accountId, accountId) : undefined,
    category ? inCategory(category) : undefined,
    typeFilter && ofType(typeFilter),
  );
}
