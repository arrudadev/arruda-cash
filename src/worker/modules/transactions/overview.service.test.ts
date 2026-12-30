import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { describe, expect, it } from "vitest";
import { createCategory } from "../../../../test/worker/create-category";
import { createTransaction } from "../../../../test/worker/create-transaction";
import { createUser } from "../../../../test/worker/create-user";
import { OverviewRepository } from "./overview.repository";
import { OverviewService } from "./overview.service";
import { TransactionsRepository } from "./transactions.repository";

const transactions = new TransactionsRepository(createDatabase(env.DB));
const service = new OverviewService(new OverviewRepository(createDatabase(env.DB)));

describe("get", () => {
  it("adds up the categories into the totals of the month", async () => {
    const userId = await createUser();
    const category = await createCategory(userId);
    await createTransaction(userId, category);
    await createTransaction(userId, category);
    await createTransaction(userId);

    await expect(service.get(userId, "2026-03")).resolves.toEqual({
      hasAny: true,
      spentCents: 3000,
      previousSpentCents: null,
      count: 3,
      categories: expect.arrayContaining([
        { categoryId: category, spentCents: 2000, previousSpentCents: 0 },
        { categoryId: null, spentCents: 1000, previousSpentCents: 0 },
      ]),
      uncategorized: 1,
      review: 0,
    });
  });

  it("gives the total of the month before, in the next one", async () => {
    const userId = await createUser();
    await createTransaction(userId);

    await expect(service.get(userId, "2026-04")).resolves.toMatchObject({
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

    await expect(service.get(userId, "2026-04")).resolves.toMatchObject({
      previousSpentCents: 0,
    });
  });

  it("has no total of the month before when nothing there counts", async () => {
    const userId = await createUser();
    const ignored = await createTransaction(userId);
    await transactions.correct(userId, ignored, { ignoredReason: "card_bill" });

    await expect(service.get(userId, "2026-04")).resolves.toMatchObject({
      hasAny: true,
      previousSpentCents: null,
    });
  });

  it("answers a user without transactions", async () => {
    await expect(service.get(await createUser(), "2026-03")).resolves.toEqual({
      hasAny: false,
      spentCents: 0,
      previousSpentCents: null,
      count: 0,
      categories: [],
      uncategorized: 0,
      review: 0,
    });
  });
});
