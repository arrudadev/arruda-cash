import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createUser } from "../../../../test/worker/create-user";
import { storedCorrections, storedTransactions } from "../../../../test/worker/stored-transactions";
import { ImportStartRepository } from "./import-start.repository";
import { type TransactionData, TransactionsRepository } from "./transactions.repository";

const repository = new ImportStartRepository(createDatabase(env.DB));
const transactions = new TransactionsRepository(createDatabase(env.DB));

let owner: string;
let other: string;
let accountId: string;
let otherAccountId: string;

beforeEach(async () => {
  owner = await createUser();
  other = await createUser();
  accountId = (await createAccount(owner)).id;
  otherAccountId = (await createAccount(other)).id;
});

function on(date: string, changes: Partial<TransactionData> = {}): TransactionData {
  return {
    pluggyTransactionId: `${date}-${crypto.randomUUID()}`,
    date,
    occurredAt: new Date(`${date}T03:00:00Z`),
    amountCents: -1000,
    description: "Loja Fictícia",
    searchText: "loja ficticia",
    matchText: "loja ficticia",
    installmentNumber: null,
    installmentTotal: null,
    ...changes,
  };
}

const daysOf = async (userId: string) => (await storedTransactions(userId)).map(({ date }) => date);

async function idOn(date: string) {
  const found = (await storedTransactions(owner)).find((transaction) => transaction.date === date);
  return found?.id ?? "";
}

describe("find", () => {
  it("returns the last month saved by the user, and none to another", async () => {
    await expect(repository.find(owner)).resolves.toBeUndefined();

    await repository.save(owner, "2026-06");
    await repository.save(owner, "2026-04");

    await expect(repository.find(owner)).resolves.toBe("2026-04");
    await expect(repository.find(other)).resolves.toBeUndefined();
  });
});

describe("countBefore and save", () => {
  it("deletes what is before the month, as it counted, with its corrections", async () => {
    await transactions.savePage(owner, accountId, "run-1", [
      on("2026-04-10"),
      on("2026-05-31"),
      on("2026-06-01"),
    ]);
    await transactions.correct(owner, await idOn("2026-04-10"), { ignoredReason: "other" });

    await expect(repository.countBefore(owner, "2026-06")).resolves.toBe(2);
    await expect(repository.save(owner, "2026-06")).resolves.toBe(2);

    await expect(daysOf(owner)).resolves.toEqual(["2026-06-01"]);
    await expect(storedCorrections(owner)).resolves.toEqual([]);
    await expect(repository.countBefore(owner, "2026-06")).resolves.toBe(0);
  });

  it("keeps what the user moved across the month, to either side", async () => {
    await transactions.savePage(owner, accountId, "run-1", [on("2026-05-31"), on("2026-06-01")]);
    await transactions.moveToMonth(owner, await idOn("2026-05-31"), "2026-06");
    await transactions.moveToMonth(owner, await idOn("2026-06-01"), "2026-05");

    await expect(repository.countBefore(owner, "2026-06")).resolves.toBe(0);
    await expect(repository.save(owner, "2026-06")).resolves.toBe(0);

    await expect(daysOf(owner)).resolves.toEqual(["2026-05-31", "2026-06-01"]);
  });

  it("does not count or delete the transactions of another user", async () => {
    await transactions.savePage(other, otherAccountId, "run-1", [on("2026-05-10")]);

    await expect(repository.countBefore(owner, "2026-06")).resolves.toBe(0);
    await expect(repository.save(owner, "2026-06")).resolves.toBe(0);

    await expect(daysOf(other)).resolves.toEqual(["2026-05-10"]);
  });
});

describe("importing after it", () => {
  it("does not save what is new and from before the month, only for that user", async () => {
    await repository.save(owner, "2026-06");
    const page = [on("2026-05-31"), on("2026-06-01")];

    await transactions.savePage(owner, accountId, "run-1", page);
    await transactions.savePage(other, otherAccountId, "run-1", page);

    await expect(daysOf(owner)).resolves.toEqual(["2026-06-01"]);
    await expect(daysOf(other)).resolves.toEqual(["2026-05-31", "2026-06-01"]);
  });

  it("still updates one from before the month that was kept", async () => {
    const moved = on("2026-05-31");
    await transactions.savePage(owner, accountId, "run-1", [moved]);
    await transactions.moveToMonth(owner, await idOn("2026-05-31"), "2026-06");
    await repository.save(owner, "2026-06");

    await transactions.savePage(owner, accountId, "run-2", [{ ...moved, amountCents: -2500 }]);

    await expect(storedTransactions(owner)).resolves.toMatchObject([
      { amount_cents: -2500, own_month: "2026-06", last_seen_run_id: "run-2" },
    ]);
  });
});
