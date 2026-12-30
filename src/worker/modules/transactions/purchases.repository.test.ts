import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createUser } from "../../../../test/worker/create-user";
import { storedTransactions } from "../../../../test/worker/stored-transactions";
import { toMatchText, toSearchText } from "./search-text";
import { type TransactionData, TransactionsRepository } from "./transactions.repository";

const repository = new TransactionsRepository(createDatabase(env.DB));

interface Sent {
  number?: number | null;
  total?: number | null;
  date?: string;
  description?: string;
  amountCents?: number;
}

/** The installment `number` of ten of a purchase made on the 10th of January, unless told otherwise. */
function installment({
  number = 3,
  total = 10,
  date,
  description = "Loja Exemplo",
  amountCents = -8990,
}: Sent = {}): TransactionData {
  const day = date ?? `2026-${String(number ?? 1).padStart(2, "0")}-10`;
  return {
    pluggyTransactionId: crypto.randomUUID(),
    date: day,
    occurredAt: new Date(`${day}T03:00:00Z`),
    amountCents,
    description,
    searchText: toSearchText(description),
    matchText: toMatchText(description),
    installmentNumber: number,
    installmentTotal: total,
  };
}

async function card() {
  const userId = await createUser();
  const account = await createAccount(userId, "credit_card");
  return { userId, accountId: account.id };
}

type Card = Awaited<ReturnType<typeof card>>;

async function save({ userId, accountId }: Card, sent: Sent[], runId = "run-1") {
  const data = sent.map(installment);
  await repository.savePage(userId, accountId, runId, data);
  const stored = await storedTransactions(userId);
  return data.map(
    ({ pluggyTransactionId }) =>
      stored.find((item) => item.pluggy_transaction_id === pluggyTransactionId)?.id ?? "",
  );
}

const namesOf = async (userId: string) =>
  (await storedTransactions(userId)).map(({ own_description }) => own_description);

const fridge = { description: "Geladeira", searchText: "geladeira" };

const purchase = [{ number: 1 }, { number: 2 }, { number: 3 }];

function review(id: string) {
  return env.DB.prepare("UPDATE bank_transaction SET missing_since = 1000 WHERE id = ?")
    .bind(id)
    .run();
}

function moveTo(id: string, month: string) {
  return env.DB.prepare("UPDATE bank_transaction SET own_month = ? WHERE id = ?")
    .bind(month, id)
    .run();
}

describe("rename of an installment", () => {
  it("names every installment of the purchase, whatever the one that was opened", async () => {
    const mine = await card();
    const ids = await save(mine, [{ number: 1 }, { number: 2 }, { number: 9 }]);

    await expect(repository.rename(mine.userId, ids[1] ?? "", fridge)).resolves.toBe(true);

    await expect(storedTransactions(mine.userId)).resolves.toMatchObject(
      ids.map((id) => ({ id, own_description: "Geladeira", own_search_text: "geladeira" })),
    );
  });

  it.each([
    ["nothing", null],
    ["the bank description of the opened one", { description: "Loja 2/10", searchText: "loja" }],
  ])("goes back to the bank description of each with %s", async (_, name) => {
    const mine = await card();
    const ids = await save(mine, [
      { number: 1, description: "Loja 1/10" },
      { number: 2, description: "Loja 2/10" },
    ]);
    await repository.rename(mine.userId, ids[0] ?? "", fridge);

    await repository.rename(mine.userId, ids[1] ?? "", name);

    await expect(namesOf(mine.userId)).resolves.toEqual([null, null]);
  });

  it("takes amounts that differ by some cents, and what was ignored or moved", async () => {
    const mine = await card();
    const ids = await save(mine, [{ number: 1, amountCents: -8993 }, { number: 2 }, { number: 3 }]);
    await moveTo(ids[1] ?? "", "2026-09");
    await repository.correct(mine.userId, ids[2] ?? "", { ignoredReason: "other" });

    await repository.rename(mine.userId, ids[0] ?? "", fridge);

    await expect(namesOf(mine.userId)).resolves.toEqual(["Geladeira", "Geladeira", "Geladeira"]);
  });

  it("takes installments of days that differ, in the month of each", async () => {
    const mine = await card();
    const ids = await save(mine, [
      { number: 1, date: "2025-11-30" },
      { number: 3, date: "2026-01-28" },
    ]);

    await repository.rename(mine.userId, ids[0] ?? "", fridge);

    await expect(namesOf(mine.userId)).resolves.toEqual(["Geladeira", "Geladeira"]);
  });

  it.each([
    ["3/10", ["LOJA 1/10", "LOJA 3/10"]],
    ["03/10", ["LOJA 01/10", "LOJA 03/10"]],
    ["a separator", ["LOJA - PARC 01/10", "LOJA - PARC 03/10"]],
    ["no space", ["LOJA-1/10", "LOJA-3/10"]],
  ])("takes the number of each off the end of its description, with %s", async (_, texts) => {
    const mine = await card();
    const [first] = await save(mine, [
      { number: 1, description: texts[0] ?? "" },
      { number: 3, description: texts[1] ?? "" },
    ]);

    await repository.rename(mine.userId, first ?? "", fridge);

    await expect(namesOf(mine.userId)).resolves.toEqual(["Geladeira", "Geladeira"]);
  });

  it.each([
    ["has another number at the end", { description: "LOJA 13/10" }],
    ["has another description", { description: "LOJA NOVA" }],
    ["was bought in another month", { date: "2026-04-10" }],
    ["has another number of installments", { total: 12 }],
    ["is a refund", { amountCents: 8990 }],
    ["is not an installment", { number: null, total: null, date: "2026-03-10" }],
  ] satisfies [string, Sent][])("leaves the one that %s", async (_, changes) => {
    const mine = await card();
    const [first] = await save(mine, [
      { number: 1, description: "LOJA" },
      { number: 3, description: "LOJA", ...changes },
    ]);

    await repository.rename(mine.userId, first ?? "", fridge);

    await expect(namesOf(mine.userId)).resolves.toEqual(["Geladeira", null]);
  });

  it("leaves the same purchase of another account", async () => {
    const mine = await card();
    const other = { ...mine, accountId: (await createAccount(mine.userId, "credit_card")).id };
    const [first] = await save(mine, [{ number: 1 }]);
    await save(other, [{ number: 2 }]);

    await repository.rename(mine.userId, first ?? "", fridge);

    await expect(namesOf(mine.userId)).resolves.toEqual(["Geladeira", null]);
  });

  it("names only the opened one when there are two equal purchases", async () => {
    const mine = await card();
    const ids = await save(mine, [{ number: 1 }, { number: 2 }, { number: 2 }]);

    await expect(repository.rename(mine.userId, ids[0] ?? "", fridge)).resolves.toBe(true);

    await expect(namesOf(mine.userId)).resolves.toEqual(["Geladeira", null, null]);
    await expect(repository.namesPurchase(mine.userId, ids[0] ?? "")).resolves.toBe(false);
  });

  it("does not take what waits for review for an equal purchase, and names it too", async () => {
    const mine = await card();
    const ids = await save(mine, [{ number: 1 }, { number: 2 }, { number: 2 }]);
    await review(ids[2] ?? "");

    await repository.rename(mine.userId, ids[0] ?? "", fridge);

    await expect(namesOf(mine.userId)).resolves.toEqual(["Geladeira", "Geladeira", "Geladeira"]);
  });

  it("changes nothing from one that waits for review", async () => {
    const mine = await card();
    const ids = await save(mine, purchase);
    await review(ids[0] ?? "");

    await expect(repository.rename(mine.userId, ids[0] ?? "", fridge)).resolves.toBe(false);

    await expect(namesOf(mine.userId)).resolves.toEqual([null, null, null]);
  });

  it("does not name the equal purchase of another user, or take back its name", async () => {
    const [mine, theirs] = [await card(), await card()];
    const [first] = await save(mine, purchase);
    const [theirFirst] = await save(theirs, purchase);
    await repository.rename(theirs.userId, theirFirst ?? "", fridge);

    await repository.rename(mine.userId, first ?? "", {
      description: "Fogão",
      searchText: "fogao",
    });
    await repository.rename(mine.userId, first ?? "", null);

    await expect(namesOf(theirs.userId)).resolves.toEqual(["Geladeira", "Geladeira", "Geladeira"]);
    await expect(repository.rename(mine.userId, theirFirst ?? "", null)).resolves.toBe(false);
    await expect(namesOf(theirs.userId)).resolves.toEqual(["Geladeira", "Geladeira", "Geladeira"]);
  });
});

describe("namesPurchase", () => {
  it("is true for an installment, and false for anything else", async () => {
    const mine = await card();
    const [part, single] = await save(mine, [{ number: 1 }, { number: null, total: null }]);

    await expect(repository.namesPurchase(mine.userId, part ?? "")).resolves.toBe(true);
    await expect(repository.namesPurchase(mine.userId, single ?? "")).resolves.toBe(false);
  });

  it("does not look at the purchases of another user", async () => {
    const [mine, theirs] = [await card(), await card()];
    const [first] = await save(mine, [{ number: 1 }]);
    await save(theirs, [{ number: 1 }]);

    await expect(repository.namesPurchase(mine.userId, first ?? "")).resolves.toBe(true);
    await expect(repository.namesPurchase(theirs.userId, first ?? "")).resolves.toBeUndefined();
  });
});
