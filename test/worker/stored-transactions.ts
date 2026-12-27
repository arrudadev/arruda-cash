import { env } from "cloudflare:workers";

export interface StoredTransaction {
  id: string;
  user_id: string;
  account_id: string;
  pluggy_transaction_id: string;
  date: string;
  occurred_at: number;
  amount_cents: number;
  description: string;
  search_text: string;
  installment_number: number | null;
  installment_total: number | null;
  first_seen_run_id: string;
  last_seen_run_id: string;
  missing_since: number | null;
  kept_at: number | null;
  created_at: number;
  updated_at: number;
}

/** Every column of the transactions of a user, in the order they were saved. */
export async function storedTransactions(userId: string) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM bank_transaction WHERE user_id = ? ORDER BY rowid",
  )
    .bind(userId)
    .all<StoredTransaction>();
  return results;
}
