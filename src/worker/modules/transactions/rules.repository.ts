import type { Database } from "@worker/platform/database/database";
import { isForeignKeyViolation } from "@worker/platform/database/foreign-key";
import { NotFoundError } from "@worker/platform/http/app-error";
import { and, count, eq, ne, notExists, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { IgnoredReason } from "./ignored-reasons";
import { transactionCorrection, transactionRule } from "./transactions.schema";

export type RuleResult = { categoryId: string } | { ignoredReason: IgnoredReason };

/** `matchText` cannot be empty. */
export type RuleData = { text: string; matchText: string } & RuleResult;

export interface Matching {
  /** The one that wins first. */
  ruleIds: string[];
  categoryId: string | null;
  ignoredReason: IgnoredReason | null;
}

export interface Preview {
  found: number;
  /** What applying would reach, even if it already has the result of the rule. Not the one asked about. */
  changes: number;
  latest: { id: string; date: string; amountCents: number }[];
  /** Whether the words are in the transaction asked about, when one is. */
  matches?: boolean;
}

// The spaces around both sides keep "posto" from matching "imposto".
const matches = (words: SQL) => sql`instr(' ' || t.match_text || ' ', ' ' || ${words} || ' ') > 0`;

const precedence = sql`length(candidate.match_text) DESC, candidate.created_at, candidate.id`;

const bestRule = (rules: SQL) => sql`(
  SELECT candidate.id FROM ${rules} AS candidate
  WHERE candidate.user_id = t.user_id AND ${matches(sql`candidate.match_text`)}
  ORDER BY ${precedence}
  LIMIT 1
)`;

const now = sql`cast(unixepoch('subsecond') * 1000 as integer)`;

const fromRule = {
  categoryId: sql`excluded.category_id`,
  ignoredReason: sql`excluded.ignored_reason`,
  source: sql`excluded.source`,
  ruleId: sql`excluded.rule_id`,
  updatedAt: sql`excluded.updated_at`,
};

// What waits for review is not corrected.
const correctable = (userId: string, transactionId: string) =>
  sql`t.id = ${transactionId} AND t.user_id = ${userId} AND t.missing_since IS NULL`;

/** The caller says what happens to a transaction `t` that already has a result from `winner` or another. */
export function applyRules(database: Database, condition: SQL) {
  return (
    database
      .insert(transactionCorrection)
      // In the order the schema declares the columns, which may not be the one of the table.
      .select(sql`
        SELECT t.id, t.user_id, winner.category_id, winner.ignored_reason, 'rule', winner.id,
          ${now}, ${now}
        FROM bank_transaction AS t
        JOIN transaction_rule AS winner
          ON winner.user_id = t.user_id AND winner.id = ${bestRule(sql`transaction_rule`)}
        WHERE ${condition}
      `)
  );
}

export class RulesRepository {
  constructor(private readonly database: Database) {}

  listByUser(userId: string) {
    return this.database
      .select({
        id: transactionRule.id,
        text: transactionRule.text,
        categoryId: transactionRule.categoryId,
        ignoredReason: transactionRule.ignoredReason,
        transactionCount: count(transactionCorrection.transactionId),
      })
      .from(transactionRule)
      .leftJoin(
        transactionCorrection,
        and(
          eq(transactionCorrection.ruleId, transactionRule.id),
          eq(transactionCorrection.userId, transactionRule.userId),
        ),
      )
      .where(eq(transactionRule.userId, userId))
      .groupBy(transactionRule.id);
  }

  async exists(userId: string, id: string) {
    const found = await this.database
      .select({ id: transactionRule.id })
      .from(transactionRule)
      .where(ownedBy(userId, id))
      .limit(1);
    return found.length > 0;
  }

  /**
   * With `transactionId`, the rule also gives its result to that transaction, whatever it had. `false`, and nothing
   * saved, when the user already has a rule with these words, or that transaction cannot take this one.
   */
  async create(userId: string, id: string, data: RuleData, apply: boolean, transactionId?: string) {
    const { text, matchText, categoryId, ignoredReason } = columnsOf(data);
    // In the batch, so that a sync cannot change the transaction between the check and the writes.
    const takes = transactionId
      ? sql`EXISTS (
          SELECT 1 FROM bank_transaction AS t
          WHERE ${correctable(userId, transactionId)} AND ${matches(sql`${matchText}`)}
        )`
      : sql`true`;
    const insert = this.database
      .insert(transactionRule)
      .select(sql`
        SELECT ${id}, ${userId}, ${text}, ${matchText}, ${categoryId}, ${ignoredReason}, ${now}, ${now}
        WHERE ${takes}
      `)
      .onConflictDoNothing({ target: [transactionRule.userId, transactionRule.matchText] })
      .returning({ id: transactionRule.id });

    return this.save(async () => {
      const [created] = await this.database.batch([
        insert,
        ...(transactionId ? [this.giveResult(userId, id, transactionId)] : []),
        ...(apply ? [this.applyRule(userId, id, matchText)] : []),
      ]);
      return created.length > 0;
    });
  }

  /** `undefined` when the user has no such transaction, or still has to review it. */
  async takesTransaction(userId: string, transactionId: string, matchText: string) {
    const [transaction] = await this.database.all<{ takes: number }>(sql`
      SELECT ${matches(sql`${matchText}`)} AS takes
      FROM bank_transaction AS t
      WHERE ${correctable(userId, transactionId)}
    `);
    return transaction && transaction.takes === 1;
  }

  async matching(userId: string, transactionId: string): Promise<Matching | undefined> {
    // One statement, so that the rules and what they did are of the same moment.
    const rows = await this.database.all<Omit<Matching, "ruleIds"> & { ruleId: string | null }>(sql`
      SELECT candidate.id AS "ruleId", c.category_id AS "categoryId", c.ignored_reason AS "ignoredReason"
      FROM bank_transaction AS t
      LEFT JOIN transaction_correction AS c ON c.transaction_id = t.id AND c.user_id = t.user_id
      LEFT JOIN transaction_rule AS candidate
        ON candidate.user_id = t.user_id AND ${matches(sql`candidate.match_text`)}
      WHERE t.id = ${transactionId} AND t.user_id = ${userId}
      ORDER BY ${precedence}
    `);
    const [first] = rows;
    return (
      first && {
        ruleIds: rows.flatMap(({ ruleId }) => ruleId ?? []),
        categoryId: first.categoryId,
        ignoredReason: first.ignoredReason,
      }
    );
  }

  /** `false` when the user has no such rule, or has another one with these words. */
  async update(userId: string, id: string, data: RuleData, apply: boolean) {
    const other = alias(transactionRule, "other");
    const sameText = this.database
      .select({ id: other.id })
      .from(other)
      .where(and(eq(other.userId, userId), eq(other.matchText, data.matchText), ne(other.id, id)));
    const change = this.database
      .update(transactionRule)
      .set(columnsOf(data))
      .where(and(ownedBy(userId, id), notExists(sameText)))
      .returning({ id: transactionRule.id });

    return this.save(async () => {
      if (!apply) {
        return (await change).length > 0;
      }
      const [changed] = await this.database.batch([
        change,
        this.applyRule(userId, id, data.matchText),
      ]);
      return changed.length > 0;
    });
  }

  // What the rule categorized stays, so only its ID is taken from it.
  async delete(userId: string, id: string) {
    const [, deleted] = await this.database.batch([
      this.database
        .update(transactionCorrection)
        .set({ ruleId: null })
        .where(and(eq(transactionCorrection.userId, userId), eq(transactionCorrection.ruleId, id))),
      this.database
        .delete(transactionRule)
        .where(ownedBy(userId, id))
        .returning({ id: transactionRule.id }),
    ]);
    return deleted.length > 0;
  }

  /**
   * What a rule with these words finds. `ruleId` is the one being edited, which keeps its age, and `transactionId`
   * the one the rule is being made from, which saving changes whatever it has.
   */
  async preview(
    userId: string,
    matchText: string,
    ruleId?: string,
    transactionId?: string,
  ): Promise<Preview> {
    const id = ruleId ?? "new";
    // The rules as they would be after saving. A new one is the youngest.
    const rules = sql`(
      SELECT id, user_id, match_text, created_at FROM transaction_rule
      WHERE user_id = ${userId} AND id <> ${id}
      UNION ALL
      SELECT ${id}, ${userId}, ${matchText}, coalesce(
        (SELECT created_at FROM transaction_rule WHERE id = ${id} AND user_id = ${userId}),
        ${Number.MAX_SAFE_INTEGER}
      )
    )`;
    const found = sql`t.user_id = ${userId} AND ${matches(sql`${matchText}`)}`;

    const [[totals], latest] = await Promise.all([
      this.database.all<Pick<Preview, "found" | "changes">>(sql`
        SELECT
          count(*) AS found,
          count(*) FILTER (
            WHERE t.missing_since IS NULL AND (c.source IS NULL OR c.source = 'rule')
              AND t.id IS NOT ${transactionId ?? null} AND ${id} = ${bestRule(rules)}
          ) AS changes
        FROM bank_transaction AS t
        LEFT JOIN transaction_correction AS c ON c.transaction_id = t.id AND c.user_id = t.user_id
        WHERE ${found}
      `),
      // The panel that asks about a transaction shows none of them.
      transactionId
        ? []
        : this.database.all<Preview["latest"][number]>(sql`
            SELECT t.id, t.date, t.amount_cents AS "amountCents"
            FROM bank_transaction AS t
            WHERE ${found}
            ORDER BY t.date DESC, t.occurred_at DESC, t.id DESC
            LIMIT 3
          `),
    ]);

    return { found: totals?.found ?? 0, changes: totals?.changes ?? 0, latest };
  }

  private applyRule(userId: string, id: string, matchText: string) {
    // The words are checked so that nothing is applied when the rule could not take them.
    return applyRules(
      this.database,
      // As by hand, what waits for review is not changed.
      sql`t.user_id = ${userId} AND t.missing_since IS NULL AND winner.id = ${id}
        AND winner.match_text = ${matchText} AND ${matches(sql`winner.match_text`)}`,
    ).onConflictDoUpdate({
      target: transactionCorrection.transactionId,
      set: fromRule,
      setWhere: eq(transactionCorrection.source, "rule"),
    });
  }

  // The user is choosing it now, so it replaces a correction by hand. Against a better rule it is kept as their own,
  // or applying that one would undo it.
  private giveResult(userId: string, ruleId: string, transactionId: string) {
    const wins = sql`r.id = ${bestRule(sql`transaction_rule`)}`;

    return this.database
      .insert(transactionCorrection)
      .select(sql`
        SELECT t.id, t.user_id, r.category_id, r.ignored_reason,
          CASE WHEN ${wins} THEN 'rule' ELSE 'user' END, CASE WHEN ${wins} THEN r.id END,
          ${now}, ${now}
        FROM bank_transaction AS t
        JOIN transaction_rule AS r ON r.user_id = t.user_id AND r.id = ${ruleId}
        WHERE t.id = ${transactionId} AND t.user_id = ${userId}
      `)
      .onConflictDoUpdate({ target: transactionCorrection.transactionId, set: fromRule });
  }

  private async save(write: () => Promise<boolean>) {
    try {
      return await write();
    } catch (error) {
      // The category may be deleted after the service saw it.
      if (isForeignKeyViolation(error)) {
        throw new NotFoundError("Category not found");
      }
      throw error;
    }
  }
}

function ownedBy(userId: string, id: string) {
  return and(eq(transactionRule.id, id), eq(transactionRule.userId, userId));
}

function columnsOf({ text, matchText, ...result }: RuleData) {
  return {
    text,
    matchText,
    categoryId: "categoryId" in result ? result.categoryId : null,
    ignoredReason: "ignoredReason" in result ? result.ignoredReason : null,
  };
}
