import { env } from "cloudflare:workers";
import { AccountsRepository, type BankAccount } from "@worker/modules/accounts/accounts.repository";
import { createDatabase } from "@worker/platform/database/database";

/** A fictional account, in a bank of its own. */
export async function createAccount(userId: string, type: BankAccount["type"] = "checking") {
  const repository = new AccountsRepository(createDatabase(env.DB));
  const pluggyAccountId = crypto.randomUUID();
  await repository.createBank(
    userId,
    {
      id: crypto.randomUUID(),
      name: "Banco Exemplo",
      pluggyItemId: crypto.randomUUID(),
      syncedAt: null,
    },
    {
      inserted: [{ pluggyAccountId, type, originalName: "Conta", lastDigits: "0000" }],
      found: [],
      missing: [],
    },
  );
  const accounts = await repository.listAccounts(userId);
  const account = accounts.find((candidate) => candidate.pluggyAccountId === pluggyAccountId);
  if (!account) {
    throw new Error("The account was not created");
  }
  return { id: account.id, pluggyAccountId, type };
}
