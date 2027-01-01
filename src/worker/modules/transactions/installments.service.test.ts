import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createUser } from "../../../../test/worker/create-user";
import { storedTransactions } from "../../../../test/worker/stored-transactions";
import { InstallmentsService } from "./installments.service";
import { toMatchText, toSearchText } from "./search-text";
import { TransactionsRepository } from "./transactions.repository";

const repository = new TransactionsRepository(createDatabase(env.DB));
const service = new InstallmentsService(repository);

async function userWith(...transactions: { description: string; date: string }[]) {
  const userId = await createUser();
  const account = await createAccount(userId, "credit_card");
  await repository.savePage(
    userId,
    account.id,
    "run-1",
    transactions.map(({ description, date }) => ({
      pluggyTransactionId: crypto.randomUUID(),
      date,
      occurredAt: new Date(`${date}T03:00:00Z`),
      amountCents: -8990,
      description,
      searchText: toSearchText(description),
      matchText: toMatchText(description),
      installmentNumber: 3,
      installmentTotal: 10,
    })),
  );
  return userId;
}

const namesOf = async (userId: string) =>
  (await service.listByMonth(userId, "2027-01")).map(
    ({ description, ownDescription }) => ownDescription ?? description,
  );

describe("listByMonth", () => {
  it("returns each one as the list of transactions does", async () => {
    const userId = await userWith({ description: "Loja Exemplo", date: "2027-01-14" });
    const [stored] = await storedTransactions(userId);

    await expect(service.listByMonth(userId, "2027-01")).resolves.toEqual([
      {
        id: stored?.id,
        accountId: stored?.account_id,
        description: "Loja Exemplo",
        ownDescription: null,
        ownMonth: null,
        date: "2027-01-14",
        amountCents: -8990,
        installment: { number: 3, total: 10 },
        needsReview: false,
        categoryId: null,
        ignoredReason: null,
      },
    ]);
  });

  it("calls it as the user does", async () => {
    const userId = await userWith({ description: "PARC LOJA 03/10", date: "2027-01-14" });
    const [stored] = await storedTransactions(userId);
    await repository.rename(userId, stored?.id ?? "", {
      description: "Geladeira",
      searchText: "geladeira",
    });

    await expect(namesOf(userId)).resolves.toEqual(["Geladeira"]);
  });

  it("sorts by date, and then by the description shown, as in Portuguese", async () => {
    const userId = await userWith(
      { description: "Zeta Exemplo", date: "2027-01-05" },
      { description: "Ótica Exemplo", date: "2027-01-05" },
      { description: "Aaa Exemplo", date: "2027-01-20" },
      { description: "casa exemplo", date: "2027-01-05" },
    );

    await expect(namesOf(userId)).resolves.toEqual([
      "casa exemplo",
      "Ótica Exemplo",
      "Zeta Exemplo",
      "Aaa Exemplo",
    ]);
  });

  it("does not return the installments of another user", async () => {
    await userWith({ description: "Alheia", date: "2027-01-14" });
    const userId = await createUser();

    await expect(service.listByMonth(userId, "2027-01")).resolves.toEqual([]);
  });
});

describe("listByPeriod", () => {
  it("returns the ones of every month of it, with the month each counts in", async () => {
    const userId = await userWith(
      { description: "Loja Exemplo", date: "2027-01-14" },
      { description: "Loja Modelo", date: "2027-03-02" },
      { description: "Loja Fora", date: "2027-04-02" },
    );

    const found = await service.listByPeriod(userId, "2027-01", "2027-03");

    expect(found.map(({ month, description }) => [month, description])).toEqual([
      ["2027-01", "Loja Exemplo"],
      ["2027-03", "Loja Modelo"],
    ]);
    await expect(service.listByPeriod(await createUser(), "2027-01", "2027-03")).resolves.toEqual(
      [],
    );
  });
});
