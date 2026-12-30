import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createPlatform } from "@worker/platform/platform";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createCategory } from "../../../../test/worker/create-category";
import { createInstallment } from "../../../../test/worker/create-installment";
import { type Person, signIn } from "../../../../test/worker/sign-in";
import { storedCorrections, storedTransactions } from "../../../../test/worker/stored-transactions";
import { toMatchText, toSearchText } from "./search-text";
import { type TransactionData, TransactionsRepository } from "./transactions.repository";
import type { TransactionList } from "./transactions.service";

const platform = createPlatform(env);
const repository = new TransactionsRepository(platform.database);
const app = createApp(platform);

const firstPage = { view: "all", month: "2026-03", page: 1 };

const noSummary = {
  month: "2026-03",
  spentCents: 0,
  expenses: 0,
  refundCents: 0,
  refunds: 0,
  ignored: 0,
  review: 0,
};

let ana: Person;
let bia: Person;
let accountId: string;

beforeAll(async () => {
  ana = await signIn("ana@example.com");
  bia = await signIn("bia@example.com");
  accountId = (await createAccount(ana.id)).id;
});

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM bank_transaction").run();
});

function call(person: Person, method: string, path: string, body?: unknown) {
  return app.request(`http://localhost/api/transactions${path}`, {
    method,
    headers: { cookie: person.cookie, "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

async function search(person: Person, body: object = {}) {
  const response = await call(person, "POST", "/search", { ...firstPage, ...body });
  expect(response.status).toBe(200);
  return (await response.json()) as TransactionList;
}

async function save(...changes: Partial<TransactionData>[]) {
  await repository.savePage(
    ana.id,
    accountId,
    "run-1",
    changes.map((change) => {
      const description = change.description ?? "Loja Fictícia";
      return {
        pluggyTransactionId: crypto.randomUUID(),
        date: "2026-03-10",
        occurredAt: new Date("2026-03-10T03:00:00Z"),
        amountCents: -1000,
        description,
        searchText: toSearchText(description),
        matchText: toMatchText(description),
        installmentNumber: null,
        installmentTotal: null,
        ...change,
      };
    }),
  );
}

async function saveOne() {
  await save({});
  return (await storedTransactions(ana.id)).at(-1)?.id ?? "";
}

async function saveInReview() {
  await save({ description: "Em revisão" });
  const stored = (await storedTransactions(ana.id)).at(-1);
  await env.DB.prepare("UPDATE bank_transaction SET missing_since = 1000 WHERE id = ?")
    .bind(stored?.id)
    .run();
  return stored?.id ?? "";
}

// Every answer carries the ID of its own request, so it is left out to compare two of them.
async function errorOf(response: Response) {
  const { error } = (await response.json()) as { error: { requestId?: string } };
  return { ...error, requestId: undefined };
}

describe("POST /api/transactions/search", () => {
  it("returns the fields of the list and nothing else", async () => {
    await save({ installmentNumber: 3, installmentTotal: 10 });

    await expect(search(ana)).resolves.toEqual({
      items: [
        {
          id: expect.any(String),
          date: "2026-03-10",
          description: "Loja Fictícia",
          ownDescription: null,
          ownMonth: null,
          amountCents: -1000,
          accountId,
          installment: { number: 3, total: 10 },
          needsReview: false,
          categoryId: null,
          ignoredReason: null,
        },
      ],
      total: 1,
      counts: { all: 1, review: 1, ignored: 0, missing: 0 },
      found: { spentCents: 1000, uncounted: 0 },
      hasAny: true,
      monthSummary: {
        month: "2026-03",
        spentCents: 1000,
        expenses: 1,
        refundCents: 0,
        refunds: 0,
        ignored: 0,
        review: 0,
      },
      dayTotals: [],
    });
  });

  it("returns 25 for each page when no size is sent, and the total of the view", async () => {
    await save(...Array.from({ length: 26 }, () => ({})));
    await saveInReview();

    const [first, second, third] = [
      await search(ana),
      await search(ana, { page: 2 }),
      await search(ana, { page: 3 }),
    ];

    expect([first, second, third].map(({ items }) => items.length)).toEqual([25, 2, 0]);
    expect([first, second, third].map(({ total }) => total)).toEqual([27, 27, 27]);
  });

  it.each([25, 50, 100])("returns pages of %i", async (pageSize) => {
    await save(...Array.from({ length: 2 * pageSize + 2 }, () => ({})));

    const first = await search(ana, { pageSize });
    const second = await search(ana, { pageSize, page: 2 });
    const third = await search(ana, { pageSize, page: 3 });

    expect([first, second, third].map(({ items }) => items.length)).toEqual([
      pageSize,
      pageSize,
      2,
    ]);
    expect([first, second, third].map(({ total }) => total)).toEqual(
      Array(3).fill(2 * pageSize + 2),
    );
  });

  it("returns what is in review from every month", async () => {
    const id = await saveInReview();
    await save({});

    const result = await search(ana, { view: "review", month: "2020-01" });

    expect(result).toMatchObject({
      items: [{ id, installment: null, needsReview: true }],
      total: 1,
      counts: { all: 0, review: 1, ignored: 0 },
    });
  });

  it("lists the ignored ones and filters by category", async () => {
    const [categorized, ignored] = [await saveOne(), await saveOne()];
    await saveOne();
    const category = await createCategory(ana.id);
    await call(ana, "PUT", `/${categorized}/correction`, { categoryId: category });
    await call(ana, "PUT", `/${ignored}/correction`, { ignoredReason: "other" });

    await expect(search(ana, { view: "ignored" })).resolves.toMatchObject({
      items: [{ id: ignored, ignoredReason: "other" }],
      total: 1,
      counts: { all: 2, review: 1, ignored: 1 },
    });
    await expect(search(ana, {})).resolves.toMatchObject({ total: 2 });
    await expect(search(ana, { category })).resolves.toMatchObject({
      items: [{ id: categorized, categoryId: category }],
      total: 1,
    });
    await expect(search(ana, { category: "none" })).resolves.toMatchObject({ total: 1 });
  });

  it.each(["acai", "AÇAÍ", "  Açaí "])("finds %j whatever the accents", async (text) => {
    await save({ description: "Padaria Açaí Fictícia" }, {});

    await expect(search(ana, { text })).resolves.toMatchObject({
      items: [{ description: "Padaria Açaí Fictícia" }],
      total: 1,
    });
  });

  it("ignores an empty text", async () => {
    await save({}, {});

    await expect(search(ana, { text: "  " })).resolves.toMatchObject({ total: 2 });
  });

  it("narrows the review to what has no category, or to what the bank stopped sending", async () => {
    const gone = await saveInReview();
    await save({});
    const loose = (await storedTransactions(ana.id)).find(({ id }) => id !== gone)?.id;

    await expect(search(ana, { view: "review" })).resolves.toMatchObject({
      total: 2,
      counts: { review: 2, missing: 1 },
    });
    await expect(search(ana, { view: "review", reviewReason: "missing" })).resolves.toMatchObject({
      total: 1,
      items: [{ id: gone, needsReview: true }],
    });
    await expect(
      search(ana, { view: "review", reviewReason: "uncategorized" }),
    ).resolves.toMatchObject({ total: 1, items: [{ id: loose, needsReview: false }] });
  });

  it("filters by account, and tells an empty month from an app without transactions", async () => {
    await save({});

    await expect(search(ana, { accountId: crypto.randomUUID() })).resolves.toEqual({
      items: [],
      total: 0,
      counts: { all: 0, review: 0, ignored: 0, missing: 0 },
      found: { spentCents: 0, uncounted: 0 },
      hasAny: true,
      monthSummary: { ...noSummary, spentCents: 1000, expenses: 1 },
      dayTotals: [],
    });
  });

  it("returns nothing of another user", async () => {
    await saveInReview();
    await save({});
    const nothing = {
      items: [],
      total: 0,
      counts: { all: 0, review: 0, ignored: 0, missing: 0 },
      found: { spentCents: 0, uncounted: 0 },
      hasAny: false,
      monthSummary: noSummary,
      dayTotals: [],
    };

    await expect(search(bia)).resolves.toEqual(nothing);
    await expect(search(bia, { view: "review", accountId })).resolves.toEqual(nothing);
    await expect(search(bia, { userId: ana.id })).resolves.toEqual(nothing);
  });

  it.each([
    ["view", { view: "hidden" }],
    ["reviewReason", { reviewReason: "all" }],
    ["month", { month: "2026-13" }],
    ["month", { month: "2026-3" }],
    ["page", { page: 0 }],
    ["page", { page: 1.5 }],
    ["pageSize", { pageSize: 0 }],
    ["pageSize", { pageSize: 26 }],
    ["pageSize", { pageSize: 200 }],
    ["pageSize", { pageSize: "50" }],
    ["pageSize", { pageSize: null }],
    ["accountId", { accountId: "account" }],
    ["category", { category: "mercado" }],
    ["text", { text: "a".repeat(101) }],
  ])("refuses an invalid %s", async (path, body) => {
    const response = await call(ana, "POST", "/search", { ...firstPage, ...body });

    expect(response.status).toBe(400);
    await expect(errorOf(response)).resolves.toMatchObject({
      code: "VALIDATION_ERROR",
      issues: [{ path }],
    });
  });
});

describe("POST /api/transactions/search with a type", () => {
  it("takes the commitments from the categories of the user", async () => {
    const [rent, bakery] = [await saveOne(), await saveOne()];
    await save({ installmentNumber: 1, installmentTotal: 2 });
    const category = await createCategory(ana.id);
    await call(ana, "PUT", `/${rent}/correction`, { categoryId: category });
    await env.DB.prepare("UPDATE category SET commitment = 1 WHERE id = ?").bind(category).run();

    await expect(search(ana, { type: "everyday" })).resolves.toMatchObject({
      items: [{ id: bakery }],
      total: 1,
      monthSummary: { expenses: 3 },
    });
    await expect(search(ana, { type: "commitments" })).resolves.toMatchObject({ total: 2 });
    await expect(search(ana, { type: "installments" })).resolves.toMatchObject({ total: 1 });
    await expect(search(ana, { type: "no_installments" })).resolves.toMatchObject({ total: 2 });
    await expect(search(bia, { type: "commitments" })).resolves.toMatchObject({ total: 0 });
  });

  it("refuses a type that is not one", async () => {
    const response = await call(ana, "POST", "/search", { ...firstPage, type: "fixed" });

    expect(response.status).toBe(400);
  });
});

describe("POST /api/transactions/search with a sort", () => {
  const sortedBy = async (
    person: Person,
    key: string,
    direction: "asc" | "desc",
    body: object = {},
  ) =>
    (await search(person, { ...body, sort: { key, direction } })).items.map(
      ({ description }) => description,
    );

  async function idOf(description: string) {
    const stored = await storedTransactions(ana.id);
    return stored.find((transaction) => transaction.description === description)?.id ?? "";
  }

  it("sorts by description, by amount and by date", async () => {
    await save(
      { description: "Banana", amountCents: -100 },
      { description: "Abacaxi", amountCents: 700, date: "2026-03-09" },
      { description: "Caju", amountCents: -900, date: "2026-03-08" },
    );

    await expect(sortedBy(ana, "description", "asc")).resolves.toEqual([
      "Abacaxi",
      "Banana",
      "Caju",
    ]);
    await expect(sortedBy(ana, "amount", "desc")).resolves.toEqual(["Caju", "Banana", "Abacaxi"]);
    await expect(sortedBy(ana, "date", "asc")).resolves.toEqual(["Caju", "Abacaxi", "Banana"]);
    await expect(sortedBy(ana, "date", "desc")).resolves.toEqual(["Banana", "Abacaxi", "Caju"]);
  });

  it("sorts by the names of the categories and of the accounts of the user", async () => {
    const card = (await createAccount(ana.id, "credit_card")).id;
    await env.DB.prepare("UPDATE bank_account SET display_name = ? WHERE id = ?")
      .bind("Azul", card)
      .run();
    await save({ description: "Na conta" });
    await repository.savePage(ana.id, card, "run-1", [
      {
        pluggyTransactionId: crypto.randomUUID(),
        date: "2026-03-09",
        occurredAt: new Date("2026-03-09T03:00:00Z"),
        amountCents: -1000,
        description: "No cartão",
        searchText: "no cartao",
        matchText: "no cartao",
        installmentNumber: null,
        installmentTotal: null,
      },
    ]);
    const [last, first] = [
      await createCategory(ana.id, `Zoológico ${crypto.randomUUID()}`),
      await createCategory(ana.id, `Ácido ${crypto.randomUUID()}`),
    ];
    await call(ana, "PUT", `/${await idOf("Na conta")}/correction`, { categoryId: last });
    await call(ana, "PUT", `/${await idOf("No cartão")}/correction`, { categoryId: first });
    // Another user's names that would go before those of Ana.
    await createCategory(bia.id, "Aaa");
    await createAccount(bia.id);

    await expect(sortedBy(ana, "category", "asc")).resolves.toEqual(["No cartão", "Na conta"]);
    await expect(sortedBy(ana, "category", "desc")).resolves.toEqual(["Na conta", "No cartão"]);
    await expect(sortedBy(ana, "account", "asc")).resolves.toEqual(["No cartão", "Na conta"]);
    await expect(sortedBy(ana, "account", "desc")).resolves.toEqual(["Na conta", "No cartão"]);
  });

  it("does not show another user what it sorts", async () => {
    await save({});

    for (const key of ["description", "category", "account", "amount"]) {
      await expect(sortedBy(bia, key, "asc")).resolves.toEqual([]);
    }
  });

  it.each([
    "amount",
    null,
    {},
    { key: "amount" },
    { direction: "asc" },
    { key: "month", direction: "asc" },
    { key: "amount", direction: "up" },
    { key: "amount", direction: "asc", ids: [] },
  ])("refuses the sort %j", async (sort) => {
    const response = await call(ana, "POST", "/search", { ...firstPage, sort });

    expect(response.status).toBe(400);
  });
});

describe("PUT /api/transactions/:id/correction", () => {
  const correct = (person: Person, id: string, body: unknown) =>
    call(person, "PUT", `/${id}/correction`, body);

  it("gives a category, a reason not to count, and takes them back", async () => {
    const id = await saveOne();
    const categoryId = await createCategory(ana.id);

    for (const [body, stored] of [
      [{ categoryId }, [{ category_id: categoryId, ignored_reason: null }]],
      [{ ignoredReason: "card_bill" }, [{ category_id: null, ignored_reason: "card_bill" }]],
      [{ categoryId: null }, [{ category_id: null, ignored_reason: null }]],
    ] as const) {
      expect((await correct(ana, id, body)).status).toBe(204);
      await expect(storedCorrections(ana.id)).resolves.toMatchObject(stored);
    }
  });

  it.each(["own_transfer", "passed_on", "card_bill", "returned", "other"])(
    "accepts the reason %s",
    async (ignoredReason) => {
      const id = await saveOne();

      expect((await correct(ana, id, { ignoredReason })).status).toBe(204);
    },
  );

  it("answers the same for a transaction of another user, in review or that does not exist", async () => {
    const id = await saveOne();
    const inReview = await saveInReview();
    const body = { ignoredReason: "other" };

    const responses = [
      await correct(bia, id, body),
      await correct(ana, inReview, body),
      await correct(ana, crypto.randomUUID(), body),
    ];

    expect(responses.map(({ status }) => status)).toEqual([404, 404, 404]);
    const [first, ...others] = await Promise.all(responses.map(errorOf));
    expect(others).toEqual([first, first]);
    await expect(storedCorrections(ana.id)).resolves.toEqual([]);
  });

  it("answers for the category of another user as for one that does not exist", async () => {
    const id = await saveOne();
    const theirs = await createCategory(bia.id);

    const responses = [
      await correct(ana, id, { categoryId: theirs }),
      await correct(ana, id, { categoryId: crypto.randomUUID() }),
    ];

    expect(responses.map(({ status }) => status)).toEqual([404, 404]);
    const [first, second] = await Promise.all(responses.map(errorOf));
    expect(second).toEqual(first);
    await expect(storedCorrections(ana.id)).resolves.toEqual([]);
  });

  it.each([
    ["nothing", {}],
    ["both", { categoryId: null, ignoredReason: "other" }],
    ["an unknown reason", { ignoredReason: "commitment" }],
    ["a category that is not an ID", { categoryId: "mercado" }],
    ["a user", { categoryId: null, userId: "someone" }],
  ])("refuses %s", async (_, body) => {
    const response = await correct(ana, await saveOne(), body);

    expect(response.status).toBe(400);
  });
});

describe("PUT /api/transactions/:id/description", () => {
  const rename = (person: Person, id: string, body: unknown) =>
    call(person, "PUT", `/${id}/description`, body);

  it("saves the name without the spaces around it, and the search finds it", async () => {
    const id = await saveOne();
    await saveOne();

    expect((await rename(ana, id, { description: "  Padaria do João " })).status).toBe(204);

    await expect(search(ana, { text: "joao" })).resolves.toMatchObject({
      items: [{ id, description: "Loja Fictícia", ownDescription: "Padaria do João" }],
      total: 1,
      counts: { all: 1, review: 1, ignored: 0 },
    });
    await expect(search(ana, { text: "ficticia" })).resolves.toMatchObject({ total: 2 });
    await expect(search(bia, { text: "joao" })).resolves.toMatchObject({ items: [], total: 0 });
  });

  it.each([null, "", "   ", " Loja Fictícia "])(
    "goes back to the bank description with %j",
    async (description) => {
      const id = await saveOne();
      await rename(ana, id, { description: "Padaria" });

      expect((await rename(ana, id, { description })).status).toBe(204);

      await expect(search(ana)).resolves.toMatchObject({ items: [{ ownDescription: null }] });
    },
  );

  it("accepts 100 characters", async () => {
    const response = await rename(ana, await saveOne(), { description: ` ${"a".repeat(100)} ` });

    expect(response.status).toBe(204);
  });

  it("answers the same for a transaction of another user, in review or that does not exist", async () => {
    const id = await saveOne();
    await rename(ana, id, { description: "Padaria" });
    const inReview = await saveInReview();
    const before = await storedTransactions(ana.id);
    const body = { description: "Outro nome" };

    const responses = [
      await rename(bia, id, body),
      await rename(bia, id, { description: null }),
      await rename(ana, inReview, body),
      await rename(ana, crypto.randomUUID(), body),
    ];

    expect(responses.map(({ status }) => status)).toEqual([404, 404, 404, 404]);
    const [first, ...others] = await Promise.all(responses.map(errorOf));
    expect(others).toEqual([first, first, first]);
    await expect(storedTransactions(ana.id)).resolves.toEqual(before);
  });

  it.each([
    ["nothing", {}],
    ["more than 100 characters", { description: "a".repeat(101) }],
    ["a number", { description: 1 }],
    ["a user", { description: "Padaria", userId: "someone" }],
  ])("refuses %s", async (_, body) => {
    const response = await rename(ana, await saveOne(), body);

    expect(response.status).toBe(400);
  });

  it("refuses an ID in another format", async () => {
    expect((await rename(ana, "1", { description: "Padaria" })).status).toBe(400);
  });
});

describe("GET /api/transactions/:id/purchase", () => {
  const purchaseOf = (person: Person, id: string) => call(person, "GET", `/${id}/purchase`);

  it("says whether a name goes to every installment", async () => {
    const installment = await createInstallment(ana.id);

    for (const [id, namesAll] of [
      [installment, true],
      [await saveOne(), false],
    ] as const) {
      const response = await purchaseOf(ana, id);

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ namesAll });
    }
  });

  it("answers the same for a transaction of another user, in review or that does not exist", async () => {
    const id = await createInstallment(ana.id);
    const inReview = await saveInReview();

    const responses = [
      await purchaseOf(bia, id),
      await purchaseOf(ana, inReview),
      await purchaseOf(ana, crypto.randomUUID()),
    ];

    expect(responses.map(({ status }) => status)).toEqual([404, 404, 404]);
    const [first, ...others] = await Promise.all(responses.map(errorOf));
    expect(others).toEqual([first, first]);
  });

  it("refuses an ID in another format", async () => {
    expect((await purchaseOf(ana, "1")).status).toBe(400);
  });
});

describe("PUT /api/transactions/:id/month", () => {
  const move = (person: Person, id: string, body: unknown) =>
    call(person, "PUT", `/${id}/month`, body);

  it("counts it in the chosen month, with the date the bank sent", async () => {
    const id = await saveOne();

    expect((await move(ana, id, { month: "2026-04" })).status).toBe(204);

    await expect(search(ana, { month: "2026-04" })).resolves.toMatchObject({
      items: [{ id, date: "2026-03-10", ownMonth: "2026-04" }],
      monthSummary: { spentCents: 1000 },
    });
    await expect(search(ana)).resolves.toMatchObject({ items: [], monthSummary: noSummary });
    await expect(search(bia, { month: "2026-04" })).resolves.toMatchObject({ items: [] });
  });

  it.each([null, "2026-03"])("goes back to the month of the date with %j", async (month) => {
    const id = await saveOne();
    await move(ana, id, { month: "2026-04" });

    expect((await move(ana, id, { month })).status).toBe(204);

    await expect(search(ana)).resolves.toMatchObject({ items: [{ id, ownMonth: null }] });
  });

  it("answers the same for a transaction of another user, in review or that does not exist", async () => {
    const id = await saveOne();
    await move(ana, id, { month: "2026-04" });
    const inReview = await saveInReview();
    const before = await storedTransactions(ana.id);
    const body = { month: "2026-05" };

    const responses = [
      await move(bia, id, body),
      await move(bia, id, { month: null }),
      await move(ana, inReview, body),
      await move(ana, crypto.randomUUID(), body),
    ];

    expect(responses.map(({ status }) => status)).toEqual([404, 404, 404, 404]);
    const [first, ...others] = await Promise.all(responses.map(errorOf));
    expect(others).toEqual([first, first, first]);
    await expect(storedTransactions(ana.id)).resolves.toEqual(before);
  });

  it.each([
    ["nothing", {}],
    ["a month that does not exist", { month: "2026-13" }],
    ["a day", { month: "2026-04-01" }],
    ["a user", { month: "2026-04", userId: "someone" }],
  ])("refuses %s", async (_, body) => {
    const response = await move(ana, await saveOne(), body);

    expect(response.status).toBe(400);
  });

  it("refuses an ID in another format", async () => {
    expect((await move(ana, "1", { month: "2026-04" })).status).toBe(400);
  });
});

describe("POST /api/transactions/:id/keep", () => {
  it("takes the transaction out of review", async () => {
    const id = await saveInReview();

    const response = await call(ana, "POST", `/${id}/keep`);

    expect(response.status).toBe(204);
    await expect(search(ana)).resolves.toMatchObject({
      items: [{ id, needsReview: false }],
      counts: { all: 1, review: 1, ignored: 0 },
    });
  });
});

describe("DELETE /api/transactions/:id", () => {
  it("deletes the transaction", async () => {
    const id = await saveInReview();

    const response = await call(ana, "DELETE", `/${id}`);

    expect(response.status).toBe(204);
    await expect(search(ana)).resolves.toMatchObject({ items: [], hasAny: false });
  });
});

describe.each([
  ["keep", "POST", "/keep"],
  ["delete", "DELETE", ""],
])("what can not be used to %s", (_, method, suffix) => {
  it("answers the same for one out of review, of another user or that does not exist", async () => {
    const inReview = await saveInReview();
    await save({});
    const before = await storedTransactions(ana.id);
    const outOfReview = before.find(({ id }) => id !== inReview)?.id;

    const responses = [
      await call(ana, method, `/${outOfReview}${suffix}`),
      await call(bia, method, `/${inReview}${suffix}`),
      await call(ana, method, `/${crypto.randomUUID()}${suffix}`),
    ];

    expect(responses.map(({ status }) => status)).toEqual([404, 404, 404]);
    const [first, ...others] = await Promise.all(responses.map(errorOf));
    expect(others).toEqual([first, first]);
    await expect(storedTransactions(ana.id)).resolves.toEqual(before);
  });

  it("refuses an ID in another format", async () => {
    expect((await call(ana, method, `/1${suffix}`)).status).toBe(400);
  });
});

it.each([
  ["POST", "/search"],
  ["POST", `/${crypto.randomUUID()}/keep`],
  ["PUT", `/${crypto.randomUUID()}/correction`],
  ["PUT", `/${crypto.randomUUID()}/description`],
  ["DELETE", `/${crypto.randomUUID()}`],
])("needs a session for %s %s", async (method, path) => {
  const response = await call({ id: "", cookie: "" }, method, path, firstPage);

  expect(response.status).toBe(401);
});
