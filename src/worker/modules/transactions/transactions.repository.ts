import { DestinationNotFoundError } from "@worker/modules/categories/categories.errors";
import type { Database } from "@worker/platform/database/database";
import { isForeignKeyViolation } from "@worker/platform/database/foreign-key";
import { NotFoundError } from "@worker/platform/http/app-error";
import {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  not,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias, type SQLiteColumn } from "drizzle-orm/sqlite-core";
import type { IgnoredReason } from "./ignored-reasons";
import { firstImportedDay } from "./import-start.repository";
import { inheritNames, namedWith, purchaseNaming } from "./purchases.repository";
import { applyRules } from "./rules.repository";
import type { TransactionType } from "./transaction-types";
import { bankTransaction, transactionCorrection, transactionRule } from "./transactions.schema";

type Row = typeof bankTransaction.$inferSelect;

export type TransactionData = Pick<
  Row,
  | "pluggyTransactionId"
  | "date"
  | "occurredAt"
  | "amountCents"
  | "description"
  | "searchText"
  | "matchText"
  | "installmentNumber"
  | "installmentTotal"
>;

export const listedColumns = {
  id: bankTransaction.id,
  date: bankTransaction.date,
  description: bankTransaction.description,
  ownDescription: bankTransaction.ownDescription,
  ownMonth: bankTransaction.ownMonth,
  amountCents: bankTransaction.amountCents,
  accountId: bankTransaction.accountId,
  installmentNumber: bankTransaction.installmentNumber,
  installmentTotal: bankTransaction.installmentTotal,
  missingSince: bankTransaction.missingSince,
  categoryId: transactionCorrection.categoryId,
  ignoredReason: transactionCorrection.ignoredReason,
};

export const correctionOfTransaction = and(
  eq(transactionCorrection.transactionId, bankTransaction.id),
  eq(transactionCorrection.userId, bankTransaction.userId),
);

export const newestFirst = [
  desc(bankTransaction.date),
  desc(bankTransaction.occurredAt),
  desc(bankTransaction.id),
];

export const inTotals = and(
  isNull(bankTransaction.missingSince),
  isNull(transactionCorrection.ignoredReason),
);

export const spent = sql<number>`-sum(${bankTransaction.amountCents})`;

export interface TypeFilter {
  type: TransactionType;
  /** The categories of the user that are marked as commitments, which are of another module. */
  commitmentIds: string[];
}

/**
 * Every installment is a commitment, and so is what is in a category marked as one. Everyday spending is what is
 * `inTotals` and is of the type `everyday`, and both the list and the overview take it from here.
 */
export function ofType({ type, commitmentIds }: TypeFilter): SQL {
  const installment = isNotNull(bankTransaction.installmentTotal);
  // Without `coalesce`, what has no category would be neither in the list nor out of it.
  const committed = sql`(${installment} OR coalesce(${transactionCorrection.categoryId}, '') IN (SELECT value FROM json_each(${JSON.stringify(commitmentIds)})))`;

  switch (type) {
    case "everyday":
      return not(committed);
    case "commitments":
      return committed;
    case "installments":
      return installment;
    case "no_installments":
      return isNull(bankTransaction.installmentTotal);
  }
}

export type Correction = { categoryId: string | null } | { ignoredReason: IgnoredReason };

/** Why something is to review. What the bank stopped sending does not count, so it is never `uncategorized`. */
export type ReviewReason = "missing" | "uncategorized";

export interface TransactionQuery {
  view: "all" | "review" | "ignored";
  reviewReason?: ReviewReason | undefined;
  /** As `2026-12`. */
  month: string;
  accountId?: string | undefined;
  category?: string | undefined;
  typeFilter?: TypeFilter | undefined;
  /** In the format of `toSearchText`. */
  searchText?: string | undefined;
  order?: TransactionOrder | undefined;
  limit: number;
  offset: number;
}

// The names of the categories and of the accounts are of other modules, which give their IDs in the order of the names.
export type TransactionOrder = { direction: "asc" | "desc" } & (
  | { key: "date" | "description" | "amount" }
  | { key: "category" | "account"; ids: string[] }
);

export interface OwnName {
  description: string;
  /** In the format of `toSearchText`. */
  searchText: string;
}

export interface ReadPeriod {
  runId: string;
  /** As `2026-12-31`. */
  from: string;
}

/** A saved transaction that came back with another ID, and so was saved again. */
export interface Replacement {
  id: string;
  duplicateId: string;
  pluggyTransactionId: string;
  occurredAt: number;
  lastSeenAt: number;
}

export class TransactionsRepository {
  constructor(private readonly database: Database) {}

  // One statement with one parameter for all of them, because D1 accepts 100 parameters in each.
  async savePage(
    userId: string,
    accountId: string,
    runId: string,
    transactions: TransactionData[],
  ) {
    const rows = JSON.stringify(
      transactions.map((transaction) => ({
        ...transaction,
        id: crypto.randomUUID(),
        occurredAt: transaction.occurredAt.getTime(),
      })),
    );
    const now = sql`cast(unixepoch('subsecond') * 1000 as integer)`;

    await this.database.batch([
      this.database
        .insert(bankTransaction)
        // In the order the schema declares the columns, which is not the one of the table.
        .select(sql`
          SELECT
            value ->> 'id', ${userId}, ${accountId}, value ->> 'pluggyTransactionId',
            value ->> 'date', value ->> 'occurredAt', value ->> 'amountCents',
            value ->> 'description', value ->> 'searchText', value ->> 'matchText', NULL, NULL, NULL,
            value ->> 'installmentNumber', value ->> 'installmentTotal', ${runId}, ${runId}, ${now},
            NULL, NULL, ${now}, ${now}
          FROM json_each(${rows})
          WHERE value ->> 'date' >= ${firstImportedDay(userId)} OR EXISTS (
            SELECT 1 FROM bank_transaction AS saved
            WHERE saved.user_id = ${userId}
              AND saved.pluggy_transaction_id = value ->> 'pluggyTransactionId'
          )
        `)
        .onConflictDoUpdate({
          target: [bankTransaction.userId, bankTransaction.pluggyTransactionId],
          set: {
            accountId: sql`excluded.account_id`,
            date: sql`excluded.date`,
            occurredAt: sql`excluded.occurred_at`,
            amountCents: sql`excluded.amount_cents`,
            description: sql`excluded.description`,
            searchText: sql`excluded.search_text`,
            matchText: sql`excluded.match_text`,
            installmentNumber: sql`excluded.installment_number`,
            installmentTotal: sql`excluded.installment_total`,
            lastSeenRunId: sql`excluded.last_seen_run_id`,
            lastSeenAt: sql`excluded.last_seen_at`,
            missingSince: null,
            keptAt: null,
            updatedAt: sql`excluded.updated_at`,
          },
        }),
      // Only the rows that this call created have its IDs: one that was there kept its own.
      applyRules(
        this.database,
        sql`t.user_id = ${userId} AND t.id IN (SELECT value ->> 'id' FROM json_each(${rows}))`,
      ),
      inheritNames(
        this.database,
        userId,
        accountId,
        sql`${bankTransaction.id} IN (SELECT value ->> 'id' FROM json_each(${rows}))`,
      ),
    ]);
  }

  async search(
    userId: string,
    {
      view,
      reviewReason,
      month,
      accountId,
      category,
      typeFilter,
      searchText,
      order,
      limit,
      offset,
    }: TransactionQuery,
  ) {
    const matches = and(
      eq(bankTransaction.userId, userId),
      accountId ? eq(bankTransaction.accountId, accountId) : undefined,
      searchText ? described(searchText) : undefined,
    );
    const inMonth = countedIn(month);
    const filtered = and(
      category ? inCategory(category) : undefined,
      typeFilter && ofType(typeFilter),
    );
    const missing = isNotNull(bankTransaction.missingSince);
    const uncategorized = and(inMonth, inTotals, isNull(transactionCorrection.categoryId));
    const toReview = reviewReason
      ? { missing, uncategorized }[reviewReason]
      : or(missing, uncategorized);
    const views = {
      all: and(inMonth, isNull(transactionCorrection.ignoredReason), filtered),
      review: and(toReview, filtered),
      // Nothing ignored has a category, so filtering by one would always leave it empty.
      ignored: and(inMonth, isNotNull(transactionCorrection.ignoredReason)),
    };
    const listed = and(matches, views[view]);
    // The newest goes first among the equal ones, so that the pages do not repeat or skip any.
    const ordering = order ? [...sortedBy(order), ...newestFirst] : newestFirst;
    const expense = and(inTotals, lt(bankTransaction.amountCents, 0));
    const refund = and(inTotals, gt(bankTransaction.amountCents, 0));
    const ignored = isNotNull(transactionCorrection.ignoredReason);
    const waiting = and(
      isNotNull(bankTransaction.missingSince),
      isNull(transactionCorrection.ignoredReason),
    );

    const listedInTotals = and(views[view], inTotals);

    const [items, [matched], any, [summary]] = await this.database.batch([
      this.database
        .select(listedColumns)
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(listed)
        .orderBy(...ordering)
        .limit(limit)
        .offset(offset),
      this.database
        .select({
          // Named, because D1 answers a batch by column name, and two of these may be the same SQL.
          all: sql<number>`count(*) FILTER (WHERE ${views.all})`.as("all_count"),
          review: sql<number>`count(*) FILTER (WHERE ${views.review})`.as("review_count"),
          ignored: sql<number>`count(*) FILTER (WHERE ${views.ignored})`.as("ignored_count"),
          missing: sql<number>`count(*) FILTER (WHERE ${and(missing, filtered)})`.as(
            "missing_count",
          ),
          spentCents: sql<number>`coalesce(${spent} FILTER (WHERE ${listedInTotals}), 0)`.as(
            "listed_spent",
          ),
          uncounted:
            sql<number>`count(*) FILTER (WHERE ${and(views[view], not(sql`(${inTotals})`))})`.as(
              "listed_uncounted",
            ),
        })
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(matches),
      this.database
        .select({ id: bankTransaction.id })
        .from(bankTransaction)
        .where(eq(bankTransaction.userId, userId))
        .limit(1),
      this.database
        .select({
          spentCents: sql<number>`coalesce(${spent} FILTER (WHERE ${inTotals}), 0)`,
          expenses: sql<number>`count(*) FILTER (WHERE ${expense})`,
          refundCents: sql<number>`coalesce(sum(${bankTransaction.amountCents}) FILTER (WHERE ${refund}), 0)`,
          refunds: sql<number>`count(*) FILTER (WHERE ${refund})`,
          ignored: sql<number>`count(*) FILTER (WHERE ${ignored})`,
          review: sql<number>`count(*) FILTER (WHERE ${waiting})`,
        })
        .from(bankTransaction)
        .leftJoin(transactionCorrection, correctionOfTransaction)
        .where(and(eq(bankTransaction.userId, userId), inMonth)),
    ]);

    const { spentCents, uncounted, ...counts } = matched ?? {
      all: 0,
      review: 0,
      ignored: 0,
      missing: 0,
      spentCents: 0,
      uncounted: 0,
    };

    return {
      items,
      counts,
      found: { spentCents, uncounted },
      hasAny: any.length > 0,
      monthSummary: summary ?? {
        spentCents: 0,
        expenses: 0,
        refundCents: 0,
        refunds: 0,
        ignored: 0,
        review: 0,
      },
    };
  }

  listInstallments(userId: string, first: string, last = first) {
    return this.database
      .select({ ...listedColumns, month: sql<string>`${bankTransaction.month}` })
      .from(bankTransaction)
      .leftJoin(transactionCorrection, correctionOfTransaction)
      .where(installmentsOf(userId, first, last));
  }

  totalInstallments(userId: string, first: string, last: string) {
    return this.database
      .select({ month: sql<string>`${bankTransaction.month}`, amountCents: spent })
      .from(bankTransaction)
      .leftJoin(transactionCorrection, correctionOfTransaction)
      .where(installmentsOf(userId, first, last))
      .groupBy(bankTransaction.month);
  }

  async keep(userId: string, id: string) {
    const kept = await this.database
      .update(bankTransaction)
      .set({ missingSince: null, keptAt: new Date() })
      .where(inReviewOf(userId, id))
      .returning({ id: bankTransaction.id });
    return kept.length > 0;
  }

  async remove(userId: string, id: string) {
    const removed = await this.database
      .delete(bankTransaction)
      .where(inReviewOf(userId, id))
      .returning({ id: bankTransaction.id });
    return removed.length > 0;
  }

  /** `false` when the user has no such transaction, or still has to review it. */
  async correct(userId: string, id: string, correction: Correction) {
    const categoryId = "categoryId" in correction ? correction.categoryId : null;
    const ignoredReason = "ignoredReason" in correction ? correction.ignoredReason : null;

    try {
      // With neither, the row stays, so that no rule gives a category that the user took away.
      const saved = await this.database.all(sql`
        INSERT INTO transaction_correction (transaction_id, user_id, category_id, ignored_reason, source)
        SELECT id, user_id, ${categoryId}, ${ignoredReason}, 'user'
        FROM ${bankTransaction}
        WHERE ${correctableOf(userId, id)}
        ON CONFLICT (transaction_id) DO UPDATE SET
          category_id = excluded.category_id,
          ignored_reason = excluded.ignored_reason,
          source = excluded.source,
          rule_id = NULL,
          updated_at = excluded.updated_at
        RETURNING transaction_id
      `);
      return saved.length > 0;
    } catch (error) {
      // The category may be deleted after the service saw it.
      if (isForeignKeyViolation(error)) {
        throw new NotFoundError("Category not found");
      }
      throw error;
    }
  }

  /**
   * Names the transaction, or every installment of its purchase, as `namedWith` says. `null`, or the same as the
   * bank description, goes back to that one. `false` when the user has no such transaction, or still has to review it.
   */
  async rename(userId: string, id: string, name: OwnName | null) {
    const description = name?.description ?? null;
    // Compared in the statement, so that a sync cannot change the bank description in between, and with the one of
    // the transaction that was named, as each installment may have its number in its own.
    const differs = sql`${description} <> (
      SELECT ${withoutBlanks(bankTransaction.description)} FROM ${bankTransaction}
      WHERE ${and(eq(bankTransaction.userId, userId), eq(bankTransaction.id, id))}
    )`;
    const renamed = await this.database
      .update(bankTransaction)
      .set({
        ownDescription: sql`CASE WHEN ${differs} THEN ${description} END`,
        ownSearchText: sql`CASE WHEN ${differs} THEN ${name?.searchText ?? null} END`,
      })
      .where(
        and(
          eq(bankTransaction.userId, userId),
          sql`${bankTransaction.id} IN ${namedWith(userId, id)}`,
        ),
      )
      .returning({ id: bankTransaction.id });
    return renamed.length > 0;
  }

  /** `undefined` when the user has no such transaction, or still has to review it. */
  async namesPurchase(userId: string, id: string) {
    const [target] = await this.database.all<{ namesAll: number }>(purchaseNaming(userId, id));
    return target && target.namesAll === 1;
  }

  /**
   * `null`, or the month of its date, goes back to that one. `false` when the user has no such transaction, or still
   * has to review it.
   */
  async moveToMonth(userId: string, id: string, month: string | null) {
    const moved = await this.database
      .update(bankTransaction)
      // Compared in the statement, so that a sync cannot change the date in between.
      .set({
        ownMonth: sql`CASE WHEN ${month} <> substr(${bankTransaction.date}, 1, 7) THEN ${month} END`,
      })
      .where(correctableOf(userId, id))
      .returning({ id: bankTransaction.id });
    return moved.length > 0;
  }

  countByCategory(userId: string) {
    return this.database.batch([
      this.database
        .select({ categoryId: sql<string>`${transactionCorrection.categoryId}`, total: count() })
        .from(transactionCorrection)
        .where(
          and(
            eq(transactionCorrection.userId, userId),
            isNotNull(transactionCorrection.categoryId),
          ),
        )
        .groupBy(transactionCorrection.categoryId),
      this.database
        .select({ categoryId: sql<string>`${transactionRule.categoryId}`, total: count() })
        .from(transactionRule)
        .where(and(eq(transactionRule.userId, userId), isNotNull(transactionRule.categoryId)))
        .groupBy(transactionRule.categoryId),
    ]);
  }

  async moveCategory(userId: string, from: string, to: string | null) {
    const inCategory = and(
      eq(transactionCorrection.userId, userId),
      eq(transactionCorrection.categoryId, from),
    );
    const rulesInCategory = and(
      eq(transactionRule.userId, userId),
      eq(transactionRule.categoryId, from),
    );

    if (to === null) {
      await this.database.batch([
        this.database
          .delete(transactionCorrection)
          .where(and(inCategory, eq(transactionCorrection.source, "rule"))),
        // What is left is of the user, who is choosing to have no category, and no rule changes that.
        this.database.update(transactionCorrection).set({ categoryId: null }).where(inCategory),
        // A rule that was edited may still be the one of transactions in another category.
        this.database
          .update(transactionCorrection)
          .set({ ruleId: null })
          .where(
            and(
              eq(transactionCorrection.userId, userId),
              inArray(
                transactionCorrection.ruleId,
                this.database
                  .select({ id: transactionRule.id })
                  .from(transactionRule)
                  .where(rulesInCategory),
              ),
            ),
          ),
        this.database.delete(transactionRule).where(rulesInCategory),
      ]);
      return;
    }
    try {
      await this.database.batch([
        this.database.update(transactionCorrection).set({ categoryId: to }).where(inCategory),
        this.database.update(transactionRule).set({ categoryId: to }).where(rulesInCategory),
      ]);
    } catch (error) {
      // The destination may be deleted after the service saw it.
      if (isForeignKeyViolation(error)) {
        throw new DestinationNotFoundError();
      }
      throw error;
    }
  }

  async countFirstSeen(userId: string, runId: string) {
    const [result] = await this.database
      .select({ total: count() })
      .from(bankTransaction)
      .where(and(eq(bankTransaction.userId, userId), eq(bankTransaction.firstSeenRunId, runId)));
    return result?.total ?? 0;
  }

  // Two equal transactions that ever came together are both real. So one only replaces another when it was
  // first saved in a later run than the last one that found the other, even if that run did not finish. Of those
  // not found, the one found last goes first, because it is the most likely to have only changed its ID.
  listReplacements(userId: string, accountId: string, { runId, from }: ReadPeriod) {
    return this.database.all<Replacement>(sql`
      WITH candidate AS (
        SELECT
          unseen.id AS id,
          seen.id AS duplicate_id,
          seen.pluggy_transaction_id,
          seen.occurred_at,
          seen.last_seen_at,
          dense_rank() OVER (
            PARTITION BY seen.date, seen.amount_cents, seen.description, seen.installment_number,
              seen.installment_total
            ORDER BY unseen.last_seen_at DESC, unseen.id
          ) AS unseen_position,
          dense_rank() OVER (
            PARTITION BY seen.date, seen.amount_cents, seen.description, seen.installment_number,
              seen.installment_total
            ORDER BY seen.created_at DESC, seen.id
          ) AS seen_position
        FROM bank_transaction AS unseen
        JOIN bank_transaction AS seen ON seen.user_id = unseen.user_id
          AND seen.account_id = unseen.account_id
          AND seen.date = unseen.date
          AND seen.amount_cents = unseen.amount_cents
          AND seen.description = unseen.description
          AND seen.installment_number IS unseen.installment_number
          AND seen.installment_total IS unseen.installment_total
          AND seen.last_seen_run_id = ${runId}
          AND seen.first_seen_run_id <> unseen.last_seen_run_id
          AND seen.created_at >= unseen.last_seen_at
        WHERE unseen.user_id = ${userId} AND unseen.account_id = ${accountId}
          AND unseen.last_seen_run_id <> ${runId} AND unseen.occurred_at >= ${startOf(from)}
      )
      SELECT
        id,
        duplicate_id AS "duplicateId",
        pluggy_transaction_id AS "pluggyTransactionId",
        occurred_at AS "occurredAt",
        last_seen_at AS "lastSeenAt"
      FROM candidate
      WHERE unseen_position = seen_position
    `);
  }

  // The bank may not go back as far as it was asked to, so the marks start at the oldest one received.
  async closeRun(
    userId: string,
    accountId: string,
    { runId, from }: ReadPeriod,
    replacements: Replacement[],
  ) {
    const replaced = JSON.stringify(replacements);
    const own = alias(transactionCorrection, "own");
    const inAccount = and(
      eq(bankTransaction.userId, userId),
      eq(bankTransaction.accountId, accountId),
    );
    const isInAccount = (transactionId: SQL) =>
      exists(
        this.database
          .select({ id: bankTransaction.id })
          .from(bankTransaction)
          .where(and(inAccount, sql`${bankTransaction.id} = ${transactionId}`)),
      );

    await this.database.batch([
      // What a rule said on the record that stays gives way to what the user said on the duplicate.
      this.database.delete(transactionCorrection).where(
        and(
          eq(transactionCorrection.userId, userId),
          eq(transactionCorrection.source, "rule"),
          isInAccount(sql`${transactionCorrection.transactionId}`),
          sql`${transactionCorrection.transactionId} IN (
              SELECT replacement.value ->> 'id' FROM json_each(${replaced}) AS replacement
              JOIN transaction_correction AS by_user
                ON by_user.transaction_id = replacement.value ->> 'duplicateId'
              WHERE by_user.user_id = ${userId} AND by_user.source = 'user'
            )`,
        ),
      ),
      // Before the delete, which would take the correction of the duplicate with it. When the record that stays
      // already has one, it wins. The one of a rule goes with the duplicate, so that a new connection does not
      // give old transactions what the rules say today.
      this.database
        .update(transactionCorrection)
        .set({ transactionId: sql`replacement.id` })
        .from(sql`(
          SELECT DISTINCT value ->> 'id' AS id, value ->> 'duplicateId' AS duplicate_id
          FROM json_each(${replaced})
        ) AS replacement`)
        .where(
          and(
            eq(transactionCorrection.userId, userId),
            eq(transactionCorrection.source, "user"),
            sql`${transactionCorrection.transactionId} = replacement.duplicate_id`,
            isInAccount(sql`replacement.id`),
            notExists(
              this.database
                .select({ id: own.transactionId })
                .from(own)
                .where(and(eq(own.userId, userId), sql`${own.transactionId} = replacement.id`)),
            ),
          ),
        ),
      // Also before the delete. A name or a month that the record that stays already has wins.
      this.database
        .update(bankTransaction)
        .set({
          ownDescription: sql`coalesce(${bankTransaction.ownDescription}, replacement.own_description)`,
          ownSearchText: sql`coalesce(${bankTransaction.ownSearchText}, replacement.own_search_text)`,
          ownMonth: sql`coalesce(${bankTransaction.ownMonth}, replacement.own_month)`,
        })
        .from(sql`(
          SELECT DISTINCT
            pair.value ->> 'id' AS id,
            duplicate.own_description,
            duplicate.own_search_text,
            duplicate.own_month
          FROM json_each(${replaced}) AS pair
          JOIN bank_transaction AS duplicate ON duplicate.id = pair.value ->> 'duplicateId'
          WHERE duplicate.user_id = ${userId} AND duplicate.account_id = ${accountId}
            AND (duplicate.own_description IS NOT NULL OR duplicate.own_month IS NOT NULL)
        ) AS replacement`)
        .where(and(inAccount, sql`${bankTransaction.id} = replacement.id`)),
      // Before the update, because both would have the same Pluggy ID.
      this.database
        .delete(bankTransaction)
        .where(
          and(
            inAccount,
            sql`${bankTransaction.id} IN (SELECT value ->> 'duplicateId' FROM json_each(${replaced}))`,
          ),
        ),
      this.database
        .update(bankTransaction)
        .set({
          pluggyTransactionId: sql`replacement.pluggy_transaction_id`,
          occurredAt: sql`replacement.occurred_at`,
          lastSeenRunId: runId,
          lastSeenAt: sql`replacement.last_seen_at`,
          missingSince: null,
          keptAt: null,
        })
        // Without DISTINCT, SQLite reads the whole parameter again for each transaction.
        .from(sql`(
          SELECT DISTINCT
            value ->> 'id' AS id,
            value ->> 'pluggyTransactionId' AS pluggy_transaction_id,
            value ->> 'occurredAt' AS occurred_at,
            value ->> 'lastSeenAt' AS last_seen_at
          FROM json_each(${replaced})
        ) AS replacement`)
        .where(and(inAccount, sql`${bankTransaction.id} = replacement.id`)),
      this.database
        .update(bankTransaction)
        .set({ missingSince: new Date() })
        .where(
          and(
            inAccount,
            ne(bankTransaction.lastSeenRunId, runId),
            isNull(bankTransaction.missingSince),
            isNull(bankTransaction.keptAt),
            // One from before it with a new ID is not saved again, and would look like it vanished.
            sql`${bankTransaction.date} >= ${firstImportedDay(userId)}`,
            sql`${bankTransaction.occurredAt} >= (
              SELECT min(received.occurred_at) FROM bank_transaction AS received
              WHERE received.user_id = ${userId} AND received.account_id = ${accountId}
                AND received.last_seen_run_id = ${runId} AND received.occurred_at >= ${startOf(from)}
            )`,
          ),
        ),
      // Again, because one that came with a new ID looked like an equal purchase until it was removed above.
      inheritNames(this.database, userId, accountId, eq(bankTransaction.firstSeenRunId, runId)),
    ]);
  }
}

function sortedBy(order: TransactionOrder): SQL[] {
  const towards = order.direction === "asc" ? asc : desc;
  switch (order.key) {
    case "date":
      return [
        towards(bankTransaction.date),
        towards(bankTransaction.occurredAt),
        towards(bankTransaction.id),
      ];
    case "description": {
      const shown = sql`coalesce(${bankTransaction.ownSearchText}, ${bankTransaction.searchText})`;
      return [towards(withoutBlanks(shown))];
    }
    case "amount":
      // Expenses are negative, so the biggest one is the lowest amount.
      return [(order.direction === "desc" ? asc : desc)(bankTransaction.amountCents)];
    case "account":
      return [towards(positionIn(order.ids, bankTransaction.accountId))];
    case "category": {
      const group = sql`CASE
        WHEN ${transactionCorrection.ignoredReason} IS NOT NULL THEN 2
        WHEN ${transactionCorrection.categoryId} IS NULL THEN 1
        ELSE 0
      END`;
      return [asc(group), towards(positionIn(order.ids, transactionCorrection.categoryId))];
    }
  }
}

// By default, SQLite trims only spaces. A bank description may start with others, which the screen does not show.
function withoutBlanks(text: SQL | SQLiteColumn) {
  return sql`trim(${text}, char(9, 10, 13, 32, 160))`;
}

// One parameter for all the IDs, because D1 accepts 100 in a statement.
function positionIn(ids: string[], column: SQLiteColumn) {
  return sql`(SELECT key FROM json_each(${JSON.stringify(ids)}) WHERE value = ${column})`;
}

export function countedIn(first: string, last = first) {
  return between(bankTransaction.month, first, last);
}

// One definition, so that the total of a month is the sum of what is listed in it.
function installmentsOf(userId: string, first: string, last?: string) {
  return and(
    eq(bankTransaction.userId, userId),
    countedIn(first, last),
    isNotNull(bankTransaction.installmentTotal),
    lt(bankTransaction.amountCents, 0),
    inTotals,
  );
}

// Of a transaction without a name of its own, the second one is null, which matches nothing.
export function described(searchText: string) {
  return or(
    sql`instr(${bankTransaction.searchText}, ${searchText}) > 0`,
    sql`instr(${bankTransaction.ownSearchText}, ${searchText}) > 0`,
  );
}

export function inCategory(category: string) {
  // Of a transaction without a correction, both are null too.
  return category === "none"
    ? and(isNull(transactionCorrection.categoryId), isNull(transactionCorrection.ignoredReason))
    : eq(transactionCorrection.categoryId, category);
}

// What waits for review is only kept or removed.
function correctableOf(userId: string, id: string) {
  return and(
    eq(bankTransaction.id, id),
    eq(bankTransaction.userId, userId),
    isNull(bankTransaction.missingSince),
  );
}

function inReviewOf(userId: string, id: string) {
  return and(
    eq(bankTransaction.id, id),
    eq(bankTransaction.userId, userId),
    isNotNull(bankTransaction.missingSince),
  );
}

function startOf(day: string) {
  return Date.parse(`${day}T00:00:00Z`);
}
