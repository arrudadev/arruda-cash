import type { Database } from "@worker/platform/database/database";
import { and, eq, isNull, type SQL, sql } from "drizzle-orm";
import { bankTransaction } from "./transactions.schema";

/**
 * The bank does not say which purchase an installment is of. These columns are what the installments of one have in
 * common, apart from the user and the amount, which may differ by some cents.
 */
function purchaseColumns(alias: string) {
  const column = (name: string) => `${alias}.${name}`;
  const description = `rtrim(${column("description")})`;
  const number = column("installment_number");
  const total = column("installment_total");
  // A bank may end the description of each one with its number, such as "3/10" or "03/10". Only the number of
  // the row itself is taken off, and only after something that is not a digit, so that a date stays.
  const suffixes = ["%d/%d", "%02d/%02d", "%02d/%d", "%d/%02d"].map(
    (format) => `printf('${format}', ${number}, ${total})`,
  );
  const withoutNumber = suffixes.map(
    (suffix) =>
      `WHEN ${description} GLOB '*[^0-9]' || ${suffix} THEN rtrim(substr(${description}, 1, length(${description}) - length(${suffix})))`,
  );

  return {
    account_id: column("account_id"),
    total,
    // From the date and not from the month in which it counts, which the user may have changed.
    first_month: `substr(${column("date")}, 1, 4) * 12 + substr(${column("date")}, 6, 2) - ${number}`,
    description: `CASE ${withoutNumber.join(" ")} ELSE ${description} END`,
    // A refund is not the purchase, whatever else it has in common.
    expense: `${column("amount_cents")} < 0`,
  };
}

/** `target`, which is the transaction unless it waits for review, and `sibling`, its purchase. */
function purchaseOfTransaction(userId: string, id: string) {
  const ofTarget = purchaseColumns("target");
  const ofOther = purchaseColumns("other");
  const samePurchase = Object.entries(ofTarget)
    .map(([name, value]) => `(${value}) = (${ofOther[name as keyof typeof ofOther]})`)
    .join(" AND ");

  return sql`
    target AS (
      SELECT * FROM bank_transaction
      WHERE user_id = ${userId} AND id = ${id} AND missing_since IS NULL
    ),
    sibling AS (
      SELECT other.id, other.installment_number AS number, other.missing_since
      FROM target
      JOIN bank_transaction AS other ON other.user_id = target.user_id AND ${sql.raw(samePurchase)}
    )`;
}

// Two with the same number are two equal purchases, and which one each installment is of cannot be told. What
// waits for review does not tell that, as it may be the old record of one that came back with another ID.
const toldApart = sql.raw(`NOT EXISTS (
  SELECT 1 FROM sibling WHERE missing_since IS NULL GROUP BY number HAVING count(*) > 1
)`);

/**
 * The IDs that take the name given to a transaction: every installment of its purchase, or only itself when it is
 * not an installment or there is an equal purchase. None when the user has no such transaction, or has to review it.
 */
export function namedWith(userId: string, id: string) {
  return sql`(
    WITH ${purchaseOfTransaction(userId, id)}
    SELECT id FROM target
    UNION
    SELECT id FROM sibling WHERE ${toldApart}
  )`;
}

export function purchaseNaming(userId: string, id: string) {
  return sql`
    WITH ${purchaseOfTransaction(userId, id)}
    SELECT installment_total IS NOT NULL AND ${toldApart} AS "namesAll" FROM target
  `;
}

/**
 * Gives the installments of the account that `isNew` keeps the name that the others of their purchase have, unless
 * they have more than one, or there is an equal purchase. All in one statement, as a page may bring many of them.
 */
export function inheritNames(database: Database, userId: string, accountId: string, isNew: SQL) {
  const columns = purchaseColumns("installment");
  const selected = Object.entries(columns)
    .map(([name, value]) => `${value} AS ${name}`)
    .join(", ");
  const purchaseKey = sql.raw(Object.keys(columns).join(", "));

  return database
    .update(bankTransaction)
    .set({
      ownDescription: sql`inherited.own_description`,
      ownSearchText: sql`inherited.own_search_text`,
    })
    .from(sql`(
      WITH part AS (
        SELECT ${sql.raw(selected)}, id, installment_number AS number, missing_since, own_description, own_search_text
        FROM bank_transaction AS installment
        WHERE user_id = ${userId} AND account_id = ${accountId} AND installment_total IS NOT NULL
      ),
      named AS (
        SELECT ${purchaseKey}, min(own_description) AS own_description, min(own_search_text) AS own_search_text
        FROM part
        GROUP BY ${purchaseKey}
        HAVING count(DISTINCT own_description) = 1
          AND count(*) FILTER (WHERE missing_since IS NULL)
            = count(DISTINCT number) FILTER (WHERE missing_since IS NULL)
      )
      SELECT part.id, named.own_description, named.own_search_text
      FROM part JOIN named USING (${purchaseKey})
    ) AS inherited`)
    .where(
      and(
        eq(bankTransaction.userId, userId),
        eq(bankTransaction.accountId, accountId),
        // Never in place of a name already given.
        isNull(bankTransaction.ownDescription),
        sql`${bankTransaction.id} = inherited.id`,
        isNew,
      ),
    );
}
