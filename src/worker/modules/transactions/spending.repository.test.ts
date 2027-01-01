import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createCategory } from "../../../../test/worker/create-category";
import { createUser } from "../../../../test/worker/create-user";
import { saveTransaction } from "../../../../test/worker/save-transaction";
import { SpendingRepository } from "./spending.repository";
import { TransactionsRepository } from "./transactions.repository";

const transactions = new TransactionsRepository(createDatabase(env.DB));
const repository = new SpendingRepository(createDatabase(env.DB));

const march = { from: "2026-03", to: "2026-03" };
const page = { order: "newest", limit: 10, offset: 0 } as const;

/**
 * In March, 100 reais of a committed category, 30 of an installment and 20 of nothing else, less a refund of 5; in
 * February, 7. One ignored and one that waits for review do not count.
 */
async function spender() {
  const userId = await createUser();
  const account = await createAccount(userId, "credit_card");
  const housing = await createCategory(userId);
  const save = (amountCents: number, changes = {}) =>
    saveTransaction(userId, account.id, { amountCents, ...changes });

  const rent = await save(-10000, { description: "Aluguel Fictício", date: "2026-03-05" });
  await transactions.correct(userId, rent, { categoryId: housing });
  await save(-3000, { installmentNumber: 1, installmentTotal: 3, date: "2026-03-08" });
  await save(-2000, { description: "Padaria Fictícia", date: "2026-03-10" });
  await save(500, { date: "2026-03-11" });
  await save(-700, { date: "2026-02-20" });
  await transactions.correct(userId, await save(-99900), { ignoredReason: "own_transfer" });
  const missing = await save(-88800);
  await env.DB.prepare("UPDATE bank_transaction SET missing_since = 1 WHERE id = ?")
    .bind(missing)
    .run();

  return { userId, accountId: account.id, housing, commitmentIds: [housing] };
}

describe("firstMonth", () => {
  it("is the oldest month with something that counts", async () => {
    const { userId, accountId } = await spender();
    const ignored = await saveTransaction(userId, accountId, { date: "2025-01-10" });
    await transactions.correct(userId, ignored, { ignoredReason: "other" });

    await expect(repository.firstMonth(userId)).resolves.toBe("2026-02");
  });

  it("is nothing for a user without transactions, whatever the others have", async () => {
    await spender();

    await expect(repository.firstMonth(await createUser())).resolves.toBeUndefined();
  });
});

describe("totals", () => {
  it("totals what counts by month, with the refunds taken off", async () => {
    const { userId } = await spender();

    await expect(
      repository.totals(userId, { from: "2026-02", to: "2026-03" }, "month"),
    ).resolves.toEqual([
      { key: "2026-02", spentCents: 700, count: 1 },
      { key: "2026-03", spentCents: 14500, count: 4 },
    ]);
  });

  it("totals by category and by account", async () => {
    const { userId, accountId, housing } = await spender();

    await expect(repository.totals(userId, march, "category")).resolves.toEqual([
      { key: null, spentCents: 4500, count: 3 },
      { key: housing, spentCents: 10000, count: 1 },
    ]);
    await expect(repository.totals(userId, march, "account")).resolves.toEqual([
      { key: accountId, spentCents: 14500, count: 4 },
    ]);
  });

  it("filters by category, account and type", async () => {
    const { userId, accountId, housing, commitmentIds } = await spender();
    const totalOf = async (filter: object) => {
      const [row] = await repository.totals(userId, { ...march, ...filter }, "month");
      return row?.spentCents ?? 0;
    };

    await expect(totalOf({ category: housing })).resolves.toBe(10000);
    await expect(totalOf({ category: "none" })).resolves.toBe(4500);
    await expect(totalOf({ accountId })).resolves.toBe(14500);
    await expect(totalOf({ accountId: "another" })).resolves.toBe(0);
    await expect(totalOf({ typeFilter: { type: "commitments", commitmentIds } })).resolves.toBe(
      13000,
    );
    await expect(totalOf({ typeFilter: { type: "everyday", commitmentIds } })).resolves.toBe(1500);
  });

  it("does not total what is of another user, even when asked by its category and account", async () => {
    const { accountId, housing } = await spender();
    const other = await createUser();

    await expect(repository.totals(other, march, "month")).resolves.toEqual([]);
    await expect(
      repository.totals(other, { ...march, accountId, category: housing }, "category"),
    ).resolves.toEqual([]);
  });
});

describe("totalsByType", () => {
  it("splits what counts into fixed and variable", async () => {
    const { userId, commitmentIds } = await spender();

    await expect(repository.totalsByType(userId, march, commitmentIds)).resolves.toEqual({
      fixedCents: 13000,
      fixedCount: 2,
      variableCents: 1500,
      variableCount: 2,
    });
  });

  it("is zero for another user", async () => {
    const { commitmentIds } = await spender();

    await expect(
      repository.totalsByType(await createUser(), march, commitmentIds),
    ).resolves.toEqual({ fixedCents: 0, fixedCount: 0, variableCents: 0, variableCount: 0 });
  });
});

describe("list", () => {
  it("returns a page, the newest first, with the total of everything found", async () => {
    const { userId, commitmentIds } = await spender();

    const result = await repository.list(userId, march, commitmentIds, { ...page, limit: 2 });

    expect(result).toMatchObject({ count: 4, spentCents: 14500 });
    expect(result.items).toMatchObject([
      { date: "2026-03-11", month: "2026-03", fixed: 0 },
      { date: "2026-03-10", month: "2026-03", fixed: 0 },
    ]);
  });

  it("starts from the biggest expense, and skips the pages before", async () => {
    const { userId, commitmentIds } = await spender();

    const result = await repository.list(userId, march, commitmentIds, {
      order: "biggest",
      limit: 2,
      offset: 1,
    });

    expect(result.items.map(({ amountCents }) => amountCents)).toEqual([-3000, -2000]);
    expect(result.items.map(({ fixed }) => fixed)).toEqual([1, 0]);
  });

  it("searches the description", async () => {
    const { userId, commitmentIds } = await spender();

    const result = await repository.list(userId, march, commitmentIds, {
      ...page,
      searchText: "padaria",
    });

    expect(result).toMatchObject({ count: 1, spentCents: 2000 });
    expect(result.items).toMatchObject([{ description: "Padaria Fictícia" }]);
  });

  it("does not list what is of another user", async () => {
    const { accountId, housing, commitmentIds } = await spender();
    const other = await createUser();

    await expect(
      repository.list(other, { ...march, accountId, category: housing }, commitmentIds, page),
    ).resolves.toEqual({ items: [], count: 0, spentCents: 0 });
    await expect(
      repository.list(other, march, commitmentIds, { ...page, searchText: "padaria" }),
    ).resolves.toEqual({ items: [], count: 0, spentCents: 0 });
  });
});
