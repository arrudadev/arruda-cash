import type { Database } from "@worker/platform/database/database";
import { and, between, count, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { bankTransaction } from "./transactions.schema";

type Row = typeof bankTransaction.$inferSelect;

export type TransactionData = Pick<
  Row,
  | "pluggyTransactionId"
  | "date"
  | "occurredAt"
  | "amountCents"
  | "description"
  | "searchText"
  | "installmentNumber"
  | "installmentTotal"
>;

const listedColumns = {
  id: bankTransaction.id,
  date: bankTransaction.date,
  description: bankTransaction.description,
  amountCents: bankTransaction.amountCents,
  accountId: bankTransaction.accountId,
  installmentNumber: bankTransaction.installmentNumber,
  installmentTotal: bankTransaction.installmentTotal,
  missingSince: bankTransaction.missingSince,
};

export type ListedTransaction = Pick<Row, keyof typeof listedColumns>;

export interface TransactionQuery {
  view: "all" | "review";
  /** As `2026-12`. The review has every month. */
  month: string;
  accountId?: string | undefined;
  /** In the format of `toSearchText`. */
  searchText?: string | undefined;
  limit: number;
  offset: number;
}

/** A run reads one account from the day `from`, as `2026-12-31`, on. */
export interface ReadPeriod {
  runId: string;
  from: string;
}

/** A saved transaction that came back with another ID, and so was saved again. */
export interface Replacement {
  id: string;
  duplicateId: string;
  pluggyTransactionId: string;
  occurredAt: number;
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

    await this.database.run(sql`
      INSERT INTO bank_transaction (
        id, user_id, account_id, pluggy_transaction_id, date, occurred_at, amount_cents, description,
        search_text, installment_number, installment_total, first_seen_run_id, last_seen_run_id
      )
      SELECT
        value ->> 'id', ${userId}, ${accountId}, value ->> 'pluggyTransactionId', value ->> 'date',
        value ->> 'occurredAt', value ->> 'amountCents', value ->> 'description',
        value ->> 'searchText', value ->> 'installmentNumber', value ->> 'installmentTotal',
        ${runId}, ${runId}
      FROM json_each(${rows})
      WHERE true
      ON CONFLICT (user_id, pluggy_transaction_id) DO UPDATE SET
        account_id = excluded.account_id,
        date = excluded.date,
        occurred_at = excluded.occurred_at,
        amount_cents = excluded.amount_cents,
        description = excluded.description,
        search_text = excluded.search_text,
        installment_number = excluded.installment_number,
        installment_total = excluded.installment_total,
        last_seen_run_id = excluded.last_seen_run_id,
        missing_since = NULL,
        kept_at = NULL,
        updated_at = excluded.updated_at
    `);
  }

  async search(
    userId: string,
    { view, month, accountId, searchText, limit, offset }: TransactionQuery,
  ) {
    const matches = and(
      eq(bankTransaction.userId, userId),
      accountId ? eq(bankTransaction.accountId, accountId) : undefined,
      searchText ? sql`instr(${bankTransaction.searchText}, ${searchText}) > 0` : undefined,
    );
    const inMonth = between(bankTransaction.date, `${month}-01`, `${month}-31`);
    const inReview = isNotNull(bankTransaction.missingSince);

    const [items, [counts], any] = await this.database.batch([
      this.database
        .select(listedColumns)
        .from(bankTransaction)
        .where(and(matches, view === "review" ? inReview : inMonth))
        .orderBy(
          desc(bankTransaction.date),
          desc(bankTransaction.occurredAt),
          desc(bankTransaction.id),
        )
        .limit(limit)
        .offset(offset),
      this.database
        .select({
          all: sql<number>`count(*) FILTER (WHERE ${inMonth})`,
          review: sql<number>`count(*) FILTER (WHERE ${inReview})`,
        })
        .from(bankTransaction)
        .where(matches),
      this.database
        .select({ id: bankTransaction.id })
        .from(bankTransaction)
        .where(eq(bankTransaction.userId, userId))
        .limit(1),
    ]);

    return { items, counts: counts ?? { all: 0, review: 0 }, hasAny: any.length > 0 };
  }

  /** Whether it was in review. */
  async keep(userId: string, id: string) {
    const kept = await this.database
      .update(bankTransaction)
      .set({ missingSince: null, keptAt: new Date() })
      .where(inReviewOf(userId, id))
      .returning({ id: bankTransaction.id });
    return kept.length > 0;
  }

  /** Whether it was in review. */
  async remove(userId: string, id: string) {
    const removed = await this.database
      .delete(bankTransaction)
      .where(inReviewOf(userId, id))
      .returning({ id: bankTransaction.id });
    return removed.length > 0;
  }

  async countFirstSeen(userId: string, runId: string) {
    const [result] = await this.database
      .select({ total: count() })
      .from(bankTransaction)
      .where(and(eq(bankTransaction.userId, userId), eq(bankTransaction.firstSeenRunId, runId)));
    return result?.total ?? 0;
  }

  /**
   * Pairs each transaction that the run did not find with an equal one that it added. Of the equal ones not
   * found, those that were already missing are the last to get a pair.
   */
  listReplacements(userId: string, accountId: string, { runId, from }: ReadPeriod) {
    return this.database.all<Replacement>(sql`
      WITH unseen AS (
        SELECT *, row_number() OVER (
          PARTITION BY date, amount_cents, description, installment_number, installment_total
          ORDER BY coalesce(missing_since, kept_at) IS NOT NULL, occurred_at, id
        ) AS position
        FROM bank_transaction
        WHERE user_id = ${userId} AND account_id = ${accountId}
          AND last_seen_run_id <> ${runId} AND occurred_at >= ${startOf(from)}
      ),
      added AS (
        SELECT *, row_number() OVER (
          PARTITION BY date, amount_cents, description, installment_number, installment_total
          ORDER BY occurred_at, id
        ) AS position
        FROM bank_transaction
        WHERE user_id = ${userId} AND account_id = ${accountId} AND first_seen_run_id = ${runId}
      )
      SELECT
        unseen.id AS "id",
        added.id AS "duplicateId",
        added.pluggy_transaction_id AS "pluggyTransactionId",
        added.occurred_at AS "occurredAt"
      FROM unseen
      JOIN added ON added.date = unseen.date
        AND added.amount_cents = unseen.amount_cents
        AND added.description = unseen.description
        AND added.installment_number IS unseen.installment_number
        AND added.installment_total IS unseen.installment_total
        AND added.position = unseen.position
    `);
  }

  /**
   * Applies the replacements and marks as missing the other transactions that the run should have found. The
   * bank may not go back as far as it was asked to, so the oldest one received is where the marks start.
   */
  async closeRun(
    userId: string,
    accountId: string,
    { runId, from }: ReadPeriod,
    replacements: Replacement[],
  ) {
    const replaced = JSON.stringify(replacements);
    const inAccount = and(
      eq(bankTransaction.userId, userId),
      eq(bankTransaction.accountId, accountId),
    );

    await this.database.batch([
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
          missingSince: null,
          keptAt: null,
        })
        // Without DISTINCT, SQLite reads the whole parameter again for each transaction.
        .from(sql`(
          SELECT DISTINCT
            value ->> 'id' AS id,
            value ->> 'pluggyTransactionId' AS pluggy_transaction_id,
            value ->> 'occurredAt' AS occurred_at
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
            sql`${bankTransaction.occurredAt} >= (
              SELECT min(received.occurred_at) FROM bank_transaction AS received
              WHERE received.user_id = ${userId} AND received.account_id = ${accountId}
                AND received.last_seen_run_id = ${runId} AND received.occurred_at >= ${startOf(from)}
            )`,
          ),
        ),
    ]);
  }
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
