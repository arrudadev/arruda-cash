import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { describe, expect, it } from "vitest";
import { createCategory } from "../../../../test/worker/create-category";
import { createTransaction } from "../../../../test/worker/create-transaction";
import { createUser } from "../../../../test/worker/create-user";
import { CategoriesRepository } from "../categories/categories.repository";
import { CategoriesService } from "../categories/categories.service";
import { CategoryUsageService } from "./category-usage.service";
import { ImportStartRepository } from "./import-start.repository";
import { OverviewRepository } from "./overview.repository";
import { OverviewService } from "./overview.service";
import { TransactionsRepository } from "./transactions.repository";

const transactions = new TransactionsRepository(createDatabase(env.DB));
const categories = new CategoriesService(
  new CategoriesRepository(createDatabase(env.DB)),
  new CategoryUsageService(transactions),
);
const importStarts = new ImportStartRepository(createDatabase(env.DB));
const service = new OverviewService(
  new OverviewRepository(createDatabase(env.DB)),
  categories,
  importStarts,
);

describe("get", () => {
  it("adds up the categories into the totals of the month", async () => {
    const userId = await createUser();
    const category = await createCategory(userId);
    await createTransaction(userId, category);
    await createTransaction(userId, category);
    await createTransaction(userId);

    await expect(service.get(userId, { month: "2026-03" })).resolves.toEqual({
      hasAny: true,
      spentCents: 3000,
      previousSpentCents: null,
      count: 3,
      everyday: { spentCents: 3000, previousSpentCents: null, count: 3 },
      commitments: { spentCents: 0, previousSpentCents: null, count: 0 },
      categories: expect.arrayContaining([
        { categoryId: category, spentCents: 2000, previousSpentCents: 0 },
        { categoryId: null, spentCents: 1000, previousSpentCents: 0 },
      ]),
      uncategorized: 1,
      review: 0,
      importStart: null,
      months: expect.arrayContaining([{ month: "2026-03", spentCents: 3000, count: 3 }]),
      accounts: expect.any(Array),
      biggest: expect.any(Array),
    });
  });

  it("gives the twelve months up to the month, with the empty ones", async () => {
    const userId = await createUser();
    await createTransaction(userId);

    const { months } = await service.get(userId, { month: "2026-03" });

    expect(months.map(({ month }) => month)).toEqual([
      "2025-04",
      "2025-05",
      "2025-06",
      "2025-07",
      "2025-08",
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
      "2026-03",
    ]);
    expect(months[0]).toEqual({ month: "2025-04", spentCents: 0, count: 0 });
    expect(months.at(-1)).toEqual({ month: "2026-03", spentCents: 1000, count: 1 });
  });

  it("ends the twelve months at `until`, and totals the month that was asked for", async () => {
    const userId = await createUser();
    await createTransaction(userId);

    const overview = await service.get(userId, { month: "2026-03", until: "2027-02" });

    expect(overview.spentCents).toBe(1000);
    expect(overview.months[0]).toEqual({ month: "2026-03", spentCents: 1000, count: 1 });
    expect(overview.months.at(-1)).toEqual({ month: "2027-02", spentCents: 0, count: 0 });
  });

  it("has the same total in the accounts and in the month of the history", async () => {
    const userId = await createUser();
    await createTransaction(userId);
    await createTransaction(userId);
    const refunded = await createTransaction(userId);
    await env.DB.prepare("UPDATE bank_transaction SET amount_cents = 250 WHERE id = ?")
      .bind(refunded)
      .run();

    const overview = await service.get(userId, { month: "2026-03", until: "2026-06" });

    const accounts = overview.accounts.reduce((total, { spentCents }) => total + spentCents, 0);
    expect(overview.spentCents).toBe(1750);
    expect(accounts).toBe(overview.spentCents);
    expect(overview.months).toContainEqual({ month: "2026-03", spentCents: 1750, count: 3 });
  });

  it("gives the biggest expenses as the list of transactions gives them", async () => {
    const userId = await createUser();
    const id = await createTransaction(userId);

    const { biggest } = await service.get(userId, { month: "2026-03" });

    expect(biggest).toEqual([
      {
        id,
        date: "2026-03-10",
        description: "Loja Fictícia",
        ownDescription: null,
        ownMonth: null,
        amountCents: -1000,
        accountId: expect.any(String),
        installment: null,
        needsReview: false,
        categoryId: null,
        ignoredReason: null,
      },
    ]);
  });

  it("gives the total of the month before, in the next one", async () => {
    const userId = await createUser();
    await createTransaction(userId);

    await expect(service.get(userId, { month: "2026-04" })).resolves.toMatchObject({
      spentCents: 0,
      previousSpentCents: 1000,
      count: 0,
      uncategorized: 0,
    });
  });

  it("tells a month before that adds up to nothing from one with nothing", async () => {
    const userId = await createUser();
    const refunded = await createTransaction(userId);
    await createTransaction(userId);
    await env.DB.prepare("UPDATE bank_transaction SET amount_cents = 1000 WHERE id = ?")
      .bind(refunded)
      .run();

    await expect(service.get(userId, { month: "2026-04" })).resolves.toMatchObject({
      previousSpentCents: 0,
    });
  });

  it("has no total of the month before when nothing there counts", async () => {
    const userId = await createUser();
    const ignored = await createTransaction(userId);
    await transactions.correct(userId, ignored, { ignoredReason: "card_bill" });

    await expect(service.get(userId, { month: "2026-04" })).resolves.toMatchObject({
      hasAny: true,
      previousSpentCents: null,
    });
  });

  it("totals the everyday spending, and lists only its categories when asked", async () => {
    const userId = await createUser();
    const rent = await categories.create(userId, {
      name: "Moradia",
      color: "blue",
      commitment: true,
    });
    const market = await categories.create(userId, { name: "Mercado", color: "pink" });
    await createTransaction(userId, rent.id);
    await createTransaction(userId, market.id);

    const everything = await service.get(userId, { month: "2026-03" });
    const everyday = await service.get(userId, { month: "2026-03", type: "everyday" });
    const after = await service.get(userId, { month: "2026-04", type: "everyday" });

    expect(everything).toMatchObject({
      spentCents: 2000,
      everyday: { spentCents: 1000, count: 1 },
    });
    expect(everything.categories).toHaveLength(2);
    expect(everyday).toMatchObject({
      spentCents: 2000,
      count: 2,
      everyday: { spentCents: 1000, previousSpentCents: null, count: 1 },
      categories: [{ categoryId: market.id, spentCents: 1000, previousSpentCents: 0 }],
    });
    expect(after).toMatchObject({
      everyday: { spentCents: 0, previousSpentCents: 1000, count: 0 },
      categories: [{ categoryId: market.id, spentCents: 0, previousSpentCents: 1000 }],
    });
  });

  it("splits what was spent into commitments and everyday spending, which add up to it", async () => {
    const userId = await createUser();
    const rent = await categories.create(userId, {
      name: "Moradia",
      color: "blue",
      commitment: true,
    });
    const market = await categories.create(userId, { name: "Mercado", color: "pink" });
    await createTransaction(userId, rent.id);
    await createTransaction(userId, market.id);
    await createTransaction(userId);

    const found = await service.get(userId, { month: "2026-03", type: "commitments" });
    const after = await service.get(userId, { month: "2026-04", type: "commitments" });

    expect(found).toMatchObject({
      spentCents: 3000,
      commitments: { spentCents: 1000, previousSpentCents: null, count: 1 },
      everyday: { spentCents: 2000, count: 2 },
      categories: [{ categoryId: rent.id, spentCents: 1000, previousSpentCents: 0 }],
    });
    expect(found.months.at(-1)).toEqual({ month: "2026-03", spentCents: 1000, count: 3 });
    expect(after).toMatchObject({
      commitments: { spentCents: 0, previousSpentCents: 1000, count: 0 },
      categories: [{ categoryId: rent.id, spentCents: 0, previousSpentCents: 1000 }],
    });
  });

  async function startingInMarch() {
    const userId = await createUser();
    await createTransaction(userId);
    const moved = await createTransaction(userId);
    await importStarts.save(userId, "2026-03");
    // Moved to before the first month, it stays, and counts there.
    await transactions.moveToMonth(userId, moved, "2026-02");
    return userId;
  }

  it("compares nothing with a month from before the first one", async () => {
    const userId = await startingInMarch();

    await expect(service.get(userId, { month: "2026-03" })).resolves.toMatchObject({
      importStart: "2026-03",
      previousSpentCents: null,
      everyday: { previousSpentCents: null },
      commitments: { previousSpentCents: null },
      categories: [{ categoryId: null, spentCents: 1000, previousSpentCents: 0 }],
    });
    await expect(service.get(userId, { month: "2026-04" })).resolves.toMatchObject({
      previousSpentCents: 1000,
    });
  });

  it("starts the history in the first month, with the open one even when it is earlier", async () => {
    const userId = await startingInMarch();
    const monthsOf = async (month: string) =>
      (await service.get(userId, { month, until: "2026-05" })).months.map((total) => total.month);

    await expect(monthsOf("2026-04")).resolves.toEqual(["2026-03", "2026-04", "2026-05"]);
    await expect(monthsOf("2026-02")).resolves.toEqual([
      "2026-02",
      "2026-03",
      "2026-04",
      "2026-05",
    ]);
    await expect(
      service.get(userId, { month: "2026-02", until: "2026-05" }),
    ).resolves.toMatchObject({ spentCents: 1000, previousSpentCents: null });
  });

  it("does not follow the first month of another user", async () => {
    await startingInMarch();
    const userId = await createUser();
    await createTransaction(userId);

    const found = await service.get(userId, { month: "2026-04" });

    expect(found).toMatchObject({ importStart: null, previousSpentCents: 1000 });
    expect(found.months).toHaveLength(12);
  });

  it("answers a user without transactions", async () => {
    await expect(service.get(await createUser(), { month: "2026-03" })).resolves.toEqual({
      hasAny: false,
      spentCents: 0,
      previousSpentCents: null,
      count: 0,
      everyday: { spentCents: 0, previousSpentCents: null, count: 0 },
      commitments: { spentCents: 0, previousSpentCents: null, count: 0 },
      categories: [],
      uncategorized: 0,
      review: 0,
      importStart: null,
      months: expect.arrayContaining([{ month: "2026-03", spentCents: 0, count: 0 }]),
      accounts: [],
      biggest: [],
    });
  });
});
