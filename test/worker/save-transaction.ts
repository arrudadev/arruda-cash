import { env } from "cloudflare:workers";
import { toMatchText, toSearchText } from "@worker/modules/transactions/search-text";
import {
  type TransactionData,
  TransactionsRepository,
} from "@worker/modules/transactions/transactions.repository";
import { createDatabase } from "@worker/platform/database/database";
import { storedTransactions } from "./stored-transactions";

/** A fictional expense of 10 reais in March 2026, changed as the test needs. */
export async function saveTransaction(
  userId: string,
  accountId: string,
  changes: Partial<TransactionData> = {},
) {
  const repository = new TransactionsRepository(createDatabase(env.DB));
  const date = changes.date ?? "2026-03-10";
  const description = changes.description ?? "Loja Fictícia";
  const pluggyTransactionId = crypto.randomUUID();
  await repository.savePage(userId, accountId, "run-1", [
    {
      pluggyTransactionId,
      date,
      occurredAt: new Date(`${date}T03:00:00Z`),
      amountCents: -1000,
      description,
      searchText: toSearchText(description),
      matchText: toMatchText(description),
      installmentNumber: null,
      installmentTotal: null,
      ...changes,
    },
  ]);
  const stored = await storedTransactions(userId);
  return stored.find((item) => item.pluggy_transaction_id === pluggyTransactionId)?.id ?? "";
}
