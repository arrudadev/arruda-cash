import { env } from "cloudflare:workers";
import { TransactionsRepository } from "@worker/modules/transactions/transactions.repository";
import { createDatabase } from "@worker/platform/database/database";
import { createAccount } from "./create-account";
import { storedTransactions } from "./stored-transactions";

/** A fictional expense in an account of its own, with the category when there is one. */
export async function createTransaction(userId: string, categoryId?: string) {
  const repository = new TransactionsRepository(createDatabase(env.DB));
  const account = await createAccount(userId);
  const pluggyTransactionId = crypto.randomUUID();
  await repository.savePage(userId, account.id, "run-1", [
    {
      pluggyTransactionId,
      date: "2026-03-10",
      occurredAt: new Date("2026-03-10T03:00:00Z"),
      amountCents: -1000,
      description: "Loja Fictícia",
      searchText: "loja ficticia",
      matchText: "loja ficticia",
      installmentNumber: null,
      installmentTotal: null,
    },
  ]);
  const stored = await storedTransactions(userId);
  const id = stored.find((item) => item.pluggy_transaction_id === pluggyTransactionId)?.id ?? "";
  if (categoryId) {
    await repository.correct(userId, id, { categoryId });
  }
  return id;
}
