import { env } from "cloudflare:workers";
import { TransactionsRepository } from "@worker/modules/transactions/transactions.repository";
import { createDatabase } from "@worker/platform/database/database";
import { createAccount } from "./create-account";
import { storedTransactions } from "./stored-transactions";

/** A fictional purchase in installments, the third of ten, in a card of its own. */
export async function createInstallment(userId: string, { date = "2027-01-14" } = {}) {
  const repository = new TransactionsRepository(createDatabase(env.DB));
  const account = await createAccount(userId, "credit_card");
  const pluggyTransactionId = crypto.randomUUID();
  await repository.savePage(userId, account.id, "run-1", [
    {
      pluggyTransactionId,
      date,
      occurredAt: new Date(`${date}T03:00:00Z`),
      amountCents: -8990,
      description: "Loja Exemplo",
      searchText: "loja exemplo",
      matchText: "loja exemplo",
      installmentNumber: 3,
      installmentTotal: 10,
    },
  ]);
  const stored = await storedTransactions(userId);
  return stored.find((item) => item.pluggy_transaction_id === pluggyTransactionId)?.id ?? "";
}
