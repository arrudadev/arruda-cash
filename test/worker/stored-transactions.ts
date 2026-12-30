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
  match_text: string;
  own_description: string | null;
  own_search_text: string | null;
  own_month: string | null;
  month: string;
  installment_number: number | null;
  installment_total: number | null;
  first_seen_run_id: string;
  last_seen_run_id: string;
  last_seen_at: number;
  missing_since: number | null;
  kept_at: number | null;
  created_at: number;
  updated_at: number;
}

export async function storedTransactions(userId: string) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM bank_transaction WHERE user_id = ? ORDER BY rowid",
  )
    .bind(userId)
    .all<StoredTransaction>();
  return results;
}

export async function storedCorrections(userId: string) {
  const { results } = await env.DB.prepare(
    "SELECT transaction_id, category_id, ignored_reason FROM transaction_correction WHERE user_id = ?",
  )
    .bind(userId)
    .all<{ transaction_id: string; category_id: string | null; ignored_reason: string | null }>();
  return results;
}
