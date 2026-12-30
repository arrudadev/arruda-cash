import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createPlatform } from "@worker/platform/platform";
import { beforeAll, describe, expect, it } from "vitest";
import { createCategory } from "../../../../test/worker/create-category";
import { createTransaction } from "../../../../test/worker/create-transaction";
import { type Person, signIn } from "../../../../test/worker/sign-in";
import type { Overview } from "./overview.service";
import type { TransactionList } from "./transactions.service";

const app = createApp(createPlatform(env));

let ana: Person;
let bia: Person;
let categoryId: string;

beforeAll(async () => {
  ana = await signIn("ana@example.com");
  bia = await signIn("bia@example.com");
  categoryId = await createCategory(ana.id);
  await createTransaction(ana.id, categoryId);
  await createTransaction(ana.id);
});

const request = (path: string, person?: Person, body?: object) =>
  app.request(`http://localhost/api${path}`, {
    headers: {
      "content-type": "application/json",
      ...(person && { cookie: person.cookie }),
    },
    ...(body && { method: "POST", body: JSON.stringify(body) }),
  });

async function overview(person: Person, month = "2026-03") {
  const response = await request(`/overview?month=${month}`, person);
  expect(response.status).toBe(200);
  return (await response.json()) as Overview;
}

describe("GET /api/overview", () => {
  it("requires a session", async () => {
    const response = await request("/overview?month=2026-03");

    expect(response.status).toBe(401);
  });

  it.each(["", "?month=2026-13", "?month=2026-3", "?month=march"])("refuses %j", async (query) => {
    const response = await request(`/overview${query}`, ana);

    expect(response.status).toBe(400);
  });

  it("returns the numbers of the month and nothing else", async () => {
    await expect(overview(ana)).resolves.toEqual({
      hasAny: true,
      spentCents: 2000,
      previousSpentCents: null,
      count: 2,
      categories: expect.arrayContaining([
        { categoryId, spentCents: 1000, previousSpentCents: 0 },
        { categoryId: null, spentCents: 1000, previousSpentCents: 0 },
      ]),
      uncategorized: 1,
      review: 0,
    });
  });

  it("has the same total as the list of transactions", async () => {
    const response = await request("/transactions/search", ana, {
      view: "all",
      month: "2026-03",
      page: 1,
    });
    const { monthSummary } = (await response.json()) as TransactionList;

    await expect(overview(ana)).resolves.toMatchObject({ spentCents: monthSummary.spentCents });
  });

  it("does not count what is of another user", async () => {
    await expect(overview(bia)).resolves.toMatchObject({
      hasAny: false,
      spentCents: 0,
      categories: [],
      uncategorized: 0,
    });
  });
});
