import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createCategory } from "../../../../test/worker/create-category";
import { createUser } from "../../../../test/worker/create-user";
import { storedTransactions } from "../../../../test/worker/stored-transactions";
import { OverviewRepository, type Shown } from "./overview.repository";
import { toMatchText, toSearchText } from "./search-text";
import { type TransactionData, TransactionsRepository } from "./transactions.repository";

const transactions = new TransactionsRepository(createDatabase(env.DB));
const repository = new OverviewRepository(createDatabase(env.DB));

async function userWithAccount() {
  const userId = await createUser();
  const account = await createAccount(userId, "credit_card");
  return { userId, accountId: account.id };
}

type Owner = Awaited<ReturnType<typeof userWithAccount>>;

async function save({ userId, accountId }: Owner, changes: Partial<TransactionData> = {}) {
  const date = changes.date ?? "2026-03-10";
  const pluggyTransactionId = crypto.randomUUID();
  await transactions.savePage(userId, accountId, "run-1", [
    {
      pluggyTransactionId,
      date,
      occurredAt: new Date(`${date}T03:00:00Z`),
      amountCents: -1000,
      description: "Loja Fictícia",
      searchText: toSearchText("Loja Fictícia"),
      matchText: toMatchText("Loja Fictícia"),
      installmentNumber: null,
      installmentTotal: null,
      ...changes,
    },
  ]);
  const stored = await storedTransactions(userId);
  return stored.find((item) => item.pluggy_transaction_id === pluggyTransactionId)?.id ?? "";
}

async function putInReview(id: string) {
  await env.DB.prepare("UPDATE bank_transaction SET missing_since = 1000 WHERE id = ?")
    .bind(id)
    .run();
}

const read = (
  userId: string,
  month = "2026-03",
  previousMonth: string | undefined = "2026-02",
  { historyStart = "2025-04", until = month } = {},
  shown: Shown = { commitmentIds: [] },
) => repository.read(userId, { month, previousMonth, historyStart, until }, shown);

async function categoriesOf(userId: string, month?: string, previousMonth?: string) {
  const { categories } = await read(userId, month, previousMonth);
  return new Map(
    categories.map(({ categoryId, spentCents, previousSpentCents, count, previousCount }) => [
      categoryId,
      { spentCents, previousSpentCents, count, previousCount },
    ]),
  );
}

describe("read", () => {
  it("totals each category in the month and in the one before", async () => {
    const owner = await userWithAccount();
    const market = await createCategory(owner.userId);
    for (const [date, amountCents] of [
      ["2026-03-01", -1000],
      ["2026-03-31", -250],
      ["2026-02-28", -700],
      ["2026-01-31", -9999],
      ["2026-04-01", -9999],
    ] as const) {
      await transactions.correct(owner.userId, await save(owner, { date, amountCents }), {
        categoryId: market,
      });
    }

    await expect(categoriesOf(owner.userId)).resolves.toEqual(
      new Map([
        [market, { spentCents: 1250, previousSpentCents: 700, count: 2, previousCount: 1 }],
      ]),
    );
  });

  it("puts together what has no correction and what the user left with no category", async () => {
    const owner = await userWithAccount();
    await save(owner);
    await transactions.correct(owner.userId, await save(owner), { categoryId: null });

    await expect(categoriesOf(owner.userId)).resolves.toEqual(
      new Map([[null, { spentCents: 2000, previousSpentCents: 0, count: 2, previousCount: 0 }]]),
    );
  });

  it("takes a refund from what was spent, which may then be negative", async () => {
    const owner = await userWithAccount();
    await save(owner, { amountCents: -1000 });
    await save(owner, { amountCents: 1500 });

    const categories = await categoriesOf(owner.userId);

    expect(categories.get(null)).toMatchObject({ spentCents: -500, count: 2 });
  });

  it("leaves out what is ignored and what waits for review", async () => {
    const owner = await userWithAccount();
    await transactions.correct(owner.userId, await save(owner), {
      ignoredReason: "own_transfer",
    });
    await putInReview(await save(owner));
    await putInReview(await save(owner, { date: "2026-02-10" }));

    await expect(categoriesOf(owner.userId)).resolves.toEqual(new Map());
  });

  it("compares January with December of the year before", async () => {
    const owner = await userWithAccount();
    await save(owner, { date: "2026-01-01", amountCents: -100 });
    await save(owner, { date: "2025-12-31", amountCents: -200 });

    const categories = await categoriesOf(owner.userId, "2026-01", "2025-12");

    expect(categories.get(null)).toMatchObject({ spentCents: 100, previousSpentCents: 200 });
  });

  it("totals only the month when there is nothing to compare it with", async () => {
    const owner = await userWithAccount();
    await save(owner, { amountCents: -100 });
    await save(owner, { date: "2026-02-10", amountCents: -200 });

    // `undefined` would take the default of `read`.
    const { categories } = await repository.read(
      owner.userId,
      { month: "2026-03", previousMonth: undefined, historyStart: "2026-03", until: "2026-03" },
      { commitmentIds: [] },
    );

    expect(categories).toMatchObject([
      { spentCents: 100, previousSpentCents: 0, count: 1, previousCount: 0 },
    ]);
  });

  it("totals the open month even when it is before the history", async () => {
    const owner = await userWithAccount();
    for (const date of ["2025-12-10", "2026-01-10", "2026-02-10", "2026-03-10"]) {
      await save(owner, { date });
    }

    const { months } = await read(owner.userId, "2025-12", "2025-11", {
      historyStart: "2026-02",
      until: "2026-03",
    });

    expect(months.map(({ month }) => month).sort()).toEqual(["2025-12", "2026-02", "2026-03"]);
  });

  it("has no category in an empty month, but knows the user has transactions", async () => {
    const owner = await userWithAccount();
    await save(owner);

    await expect(read(owner.userId, "2026-06", "2026-05")).resolves.toMatchObject({
      categories: [],
      review: 0,
      hasAny: true,
    });
  });

  it("counts what waits for review in every month, ignored or not", async () => {
    const owner = await userWithAccount();
    await putInReview(await save(owner, { date: "2025-07-10" }));
    const ignored = await save(owner);
    await transactions.correct(owner.userId, ignored, { ignoredReason: "other" });
    await putInReview(ignored);

    await expect(read(owner.userId)).resolves.toMatchObject({ review: 2 });
  });

  it("totals each month of the window, across the turn of a year", async () => {
    const owner = await userWithAccount();
    for (const [date, amountCents] of [
      ["2025-03-31", -9999],
      ["2025-04-01", -100],
      ["2025-12-31", -200],
      ["2026-01-01", -300],
      ["2026-01-31", -400],
      ["2026-03-31", -500],
      ["2026-04-01", -9999],
    ] as const) {
      await save(owner, { date, amountCents });
    }

    const { months } = await read(owner.userId);

    expect(months).toHaveLength(4);
    expect(months).toEqual(
      expect.arrayContaining([
        { month: "2025-04", spentCents: 100, count: 1 },
        { month: "2025-12", spentCents: 200, count: 1 },
        { month: "2026-01", spentCents: 700, count: 2 },
        { month: "2026-03", spentCents: 500, count: 1 },
      ]),
    );
  });

  it("totals the months with refunds, without what is ignored or in review", async () => {
    const owner = await userWithAccount();
    await save(owner, { date: "2026-01-10", amountCents: -100 });
    await save(owner, { date: "2026-01-11", amountCents: 400 });
    await transactions.correct(owner.userId, await save(owner, { date: "2026-02-10" }), {
      ignoredReason: "other",
    });
    await putInReview(await save(owner, { date: "2026-02-11" }));

    await expect(read(owner.userId)).resolves.toMatchObject({
      months: [{ month: "2026-01", spentCents: -300, count: 2 }],
    });
  });

  it("totals each account in the month, with its refunds", async () => {
    const owner = await userWithAccount();
    const second = { userId: owner.userId, accountId: (await createAccount(owner.userId)).id };
    await save(owner, { amountCents: -1000 });
    await save(owner, { amountCents: 1500 });
    await save(second, { amountCents: -300 });
    await save(second, { date: "2026-02-10" });
    await transactions.correct(owner.userId, await save(second), { ignoredReason: "other" });
    await putInReview(await save(second));

    const { accounts } = await read(owner.userId);

    expect(accounts).toHaveLength(2);
    expect(accounts).toEqual(
      expect.arrayContaining([
        { accountId: owner.accountId, spentCents: -500 },
        { accountId: second.accountId, spentCents: 300 },
      ]),
    );
  });

  it("gives the five biggest expenses of the month, the newest first among equal ones", async () => {
    const owner = await userWithAccount();
    const small = await save(owner, { amountCents: -100 });
    const older = await save(owner, { date: "2026-03-05", amountCents: -500 });
    const newer = await save(owner, { date: "2026-03-20", amountCents: -500 });
    const later = await save(owner, {
      date: "2026-03-20",
      occurredAt: new Date("2026-03-20T15:00:00Z"),
      amountCents: -500,
    });
    const biggest = await save(owner, { amountCents: -900 });
    const second = await save(owner, { amountCents: -800 });
    await save(owner, { date: "2026-02-10", amountCents: -9999 });
    await save(owner, { amountCents: 9999 });
    await transactions.correct(owner.userId, await save(owner, { amountCents: -9999 }), {
      ignoredReason: "other",
    });
    await putInReview(await save(owner, { amountCents: -9999 }));

    const found = await read(owner.userId);

    expect(found.biggest.map(({ id }) => id)).toEqual([biggest, second, later, newer, older]);
    expect(found.biggest.map(({ id }) => id)).not.toContain(small);
  });

  it("gives an expense with what the list of transactions shows of it", async () => {
    const owner = await userWithAccount();
    const category = await createCategory(owner.userId);
    const id = await save(owner, { installmentNumber: 2, installmentTotal: 3 });
    await transactions.correct(owner.userId, id, { categoryId: category });

    const { biggest } = await read(owner.userId);

    expect(biggest).toEqual([
      {
        id,
        date: "2026-03-10",
        description: "Loja Fictícia",
        ownDescription: null,
        ownMonth: null,
        amountCents: -1000,
        accountId: owner.accountId,
        installmentNumber: 2,
        installmentTotal: 3,
        missingSince: null,
        categoryId: category,
        ignoredReason: null,
      },
    ]);
  });

  it("counts each transaction in the month the user moved it to, everywhere", async () => {
    const owner = await userWithAccount();
    const toMarch = await save(owner, { date: "2026-02-27", amountCents: -400 });
    const toFebruary = await save(owner, { date: "2026-03-02", amountCents: -900 });
    await save(owner, { amountCents: -100 });
    await transactions.moveToMonth(owner.userId, toMarch, "2026-03");
    await transactions.moveToMonth(owner.userId, toFebruary, "2026-02");

    const found = await read(owner.userId);

    expect(found.categories).toMatchObject([
      { categoryId: null, spentCents: 500, previousSpentCents: 900, count: 2, previousCount: 1 },
    ]);
    expect(found.months).toEqual([
      { month: "2026-02", spentCents: 900, count: 1 },
      { month: "2026-03", spentCents: 500, count: 2 },
    ]);
    expect(found.accounts).toEqual([{ accountId: owner.accountId, spentCents: 500 }]);
    expect(found.biggest.map(({ id, date }) => ({ id, date }))).toEqual([
      { id: toMarch, date: "2026-02-27" },
      expect.objectContaining({ date: "2026-03-10" }),
    ]);
  });

  async function typedScenario() {
    const owner = await userWithAccount();
    const rent = await createCategory(owner.userId);
    const installment = { installmentNumber: 2, installmentTotal: 3 };
    await save(owner, { amountCents: -100 });
    await save(owner, { amountCents: 30 });
    await save(owner, { amountCents: -400, ...installment });
    await save(owner, { date: "2026-02-10", amountCents: -500 });
    await save(owner, { date: "2026-02-10", amountCents: -600, ...installment });
    await transactions.correct(owner.userId, await save(owner, { amountCents: -200 }), {
      categoryId: rent,
    });
    return { owner, rent };
  }

  it("totals the everyday spending beside everything, without installments and marked ones", async () => {
    const { owner, rent } = await typedScenario();

    const { categories } = await read(owner.userId, "2026-03", "2026-02", undefined, {
      commitmentIds: [rent],
    });

    expect(categories).toEqual(
      expect.arrayContaining([
        {
          categoryId: null,
          spentCents: 470,
          previousSpentCents: 1100,
          count: 3,
          previousCount: 2,
          everydaySpentCents: 70,
          everydayPreviousSpentCents: 500,
          everydayCount: 2,
          everydayPreviousCount: 1,
        },
        expect.objectContaining({ categoryId: rent, spentCents: 200, everydayCount: 0 }),
      ]),
    );
  });

  it("keeps to the everyday spending in the months, accounts and biggest when asked", async () => {
    const { owner, rent } = await typedScenario();

    const found = await read(owner.userId, "2026-03", "2026-02", undefined, {
      commitmentIds: [rent],
      type: "everyday",
    });

    expect(found.months).toEqual([
      // The counts are of everything.
      { month: "2026-02", spentCents: 500, count: 2 },
      { month: "2026-03", spentCents: 70, count: 4 },
    ]);
    expect(found.accounts).toEqual([{ accountId: owner.accountId, spentCents: 70 }]);
    expect(found.biggest.map(({ amountCents }) => amountCents)).toEqual([-100]);
  });

  it("keeps to the commitments in the months, accounts and biggest when asked", async () => {
    const { owner, rent } = await typedScenario();

    const found = await read(owner.userId, "2026-03", "2026-02", undefined, {
      commitmentIds: [rent],
      type: "commitments",
    });

    expect(found.months).toEqual([
      { month: "2026-02", spentCents: 600, count: 2 },
      { month: "2026-03", spentCents: 600, count: 4 },
    ]);
    expect(found.accounts).toEqual([{ accountId: owner.accountId, spentCents: 600 }]);
    expect(found.biggest.map(({ amountCents }) => amountCents)).toEqual([-400, -200]);
  });

  it("does not total the everyday spending of another user", async () => {
    const { rent } = await typedScenario();
    const userId = await createUser();

    const found = await read(userId, "2026-03", "2026-02", undefined, {
      commitmentIds: [rent],
      type: "everyday",
    });

    expect(found).toMatchObject({ categories: [], months: [], accounts: [], biggest: [] });
  });

  it("does not count anything of another user", async () => {
    const other = await userWithAccount();
    const category = await createCategory(other.userId);
    await transactions.correct(other.userId, await save(other), { categoryId: category });
    await save(other, { date: "2026-02-10" });
    await putInReview(await save(other));
    const userId = await createUser();

    await expect(read(userId)).resolves.toEqual({
      categories: [],
      months: [],
      accounts: [],
      biggest: [],
      review: 0,
      hasAny: false,
    });
  });
});
