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

  it.each([
    "",
    "?month=2026-13",
    "?month=2026-3",
    "?month=march",
    "?month=march&until=2026-03",
    "?month=2026-03&until=2026-13",
    "?month=2026-03&until=2026-02",
    "?month=2026-03&until=2027-03",
    "?month=2026-03&type=installments",
  ])("refuses %j", async (query) => {
    const response = await request(`/overview${query}`, ana);

    expect(response.status).toBe(400);
  });

  it("ends the months at the month when `until` is missing", async () => {
    const { months } = await overview(ana);

    expect(months).toHaveLength(12);
    expect(months.at(-1)).toEqual({ month: "2026-03", spentCents: 2000, count: 2 });
  });

  it("ends the months as far as 11 months after the month", async () => {
    const response = await request("/overview?month=2026-03&until=2027-02", ana);
    const { months } = (await response.json()) as Overview;

    expect(response.status).toBe(200);
    expect(months[0]).toEqual({ month: "2026-03", spentCents: 2000, count: 2 });
    expect(months.at(-1)?.month).toBe("2027-02");
  });

  it("returns the numbers of the month and nothing else", async () => {
    await expect(overview(ana)).resolves.toEqual({
      hasAny: true,
      spentCents: 2000,
      previousSpentCents: null,
      count: 2,
      everyday: { spentCents: 2000, previousSpentCents: null, count: 2 },
      commitments: { spentCents: 0, previousSpentCents: null, count: 0 },
      categories: expect.arrayContaining([
        { categoryId, spentCents: 1000, previousSpentCents: 0 },
        { categoryId: null, spentCents: 1000, previousSpentCents: 0 },
      ]),
      uncategorized: 1,
      review: 0,
      importStart: null,
      months: expect.arrayContaining([{ month: "2026-03", spentCents: 2000, count: 2 }]),
      accounts: expect.arrayContaining([{ accountId: expect.any(String), spentCents: 1000 }]),
      biggest: expect.any(Array),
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

  it("gives the biggest expenses as the list of transactions gives them", async () => {
    const response = await request("/transactions/search", ana, {
      view: "all",
      month: "2026-03",
      page: 1,
      sort: { key: "amount", direction: "desc" },
    });
    const { items } = (await response.json()) as TransactionList;

    await expect(overview(ana)).resolves.toMatchObject({ biggest: items });
  });

  it("totals the everyday spending as the list of transactions filters it", async () => {
    await env.DB.prepare("UPDATE category SET commitment = 1 WHERE id = ?").bind(categoryId).run();
    const list = await request("/transactions/search", ana, {
      view: "all",
      month: "2026-03",
      page: 1,
      type: "everyday",
    });
    const { items } = (await list.json()) as TransactionList;
    const response = await request("/overview?month=2026-03&type=everyday", ana);
    const found = (await response.json()) as Overview;
    await env.DB.prepare("UPDATE category SET commitment = 0 WHERE id = ?").bind(categoryId).run();

    expect(found).toMatchObject({ spentCents: 2000, everyday: { spentCents: 1000, count: 1 } });
    expect(found.categories).toEqual([
      { categoryId: null, spentCents: 1000, previousSpentCents: 0 },
    ]);
    expect(found.biggest).toEqual(items);
  });

  it("totals the commitments as the list of transactions filters them", async () => {
    await env.DB.prepare("UPDATE category SET commitment = 1 WHERE id = ?").bind(categoryId).run();
    const list = await request("/transactions/search", ana, {
      view: "all",
      month: "2026-03",
      page: 1,
      type: "commitments",
    });
    const { found: listed } = (await list.json()) as TransactionList;
    const response = await request("/overview?month=2026-03&type=commitments", ana);
    const found = (await response.json()) as Overview;
    await env.DB.prepare("UPDATE category SET commitment = 0 WHERE id = ?").bind(categoryId).run();

    expect(found.commitments.spentCents).toBe(listed.spentCents);
    expect(found.categories).toEqual([{ categoryId, spentCents: 1000, previousSpentCents: 0 }]);
  });

  it("does not count what is of another user", async () => {
    await expect(overview(bia)).resolves.toMatchObject({
      hasAny: false,
      spentCents: 0,
      categories: [],
      uncategorized: 0,
      months: expect.arrayContaining([{ month: "2026-03", spentCents: 0, count: 0 }]),
      accounts: [],
      biggest: [],
    });
  });
});
