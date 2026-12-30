import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createPlatform } from "@worker/platform/platform";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createCategory } from "../../../../test/worker/create-category";
import { type Person, signIn } from "../../../../test/worker/sign-in";
import { storedCorrections, storedTransactions } from "../../../../test/worker/stored-transactions";
import type { Preview } from "./rules.repository";
import { toMatchText, toSearchText } from "./search-text";
import { TransactionsRepository } from "./transactions.repository";

const platform = createPlatform(env);
const transactions = new TransactionsRepository(platform.database);
const app = createApp(platform);

let ana: Person;
let bia: Person;
let accountId: string;

beforeAll(async () => {
  ana = await signIn("ana@example.com");
  bia = await signIn("bia@example.com");
  accountId = (await createAccount(ana.id)).id;
});

beforeEach(async () => {
  await env.DB.batch(
    ["bank_transaction", "transaction_rule"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
  );
});

function call(person: Person, method: string, path: string, body?: unknown) {
  return app.request(`http://localhost/api/rules${path}`, {
    method,
    headers: { cookie: person.cookie, "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

const list = async (person: Person) => (await call(person, "GET", "")).json();

const rule = { text: "Loja Exemplo", apply: false, ignoredReason: "card_bill" };

async function create(person: Person, changes: object = {}) {
  const response = await call(person, "POST", "", { ...rule, ...changes });
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

function save(description: string) {
  return transactions.savePage(ana.id, accountId, "run-1", [
    {
      pluggyTransactionId: crypto.randomUUID(),
      date: "2026-03-10",
      occurredAt: new Date("2026-03-10T03:00:00Z"),
      amountCents: -1234,
      description,
      searchText: toSearchText(description),
      matchText: toMatchText(description),
      installmentNumber: null,
      installmentTotal: null,
    },
  ]);
}

const idOfSaved = async () => (await storedTransactions(ana.id))[0]?.id ?? "";

// Every answer carries the ID of its own request, so it is left out to compare two of them.
async function errorOf(response: Response) {
  const { error } = (await response.json()) as { error: { requestId?: string } };
  return { ...error, requestId: undefined };
}

describe("rules routes", () => {
  it("creates, lists, edits and deletes a rule", async () => {
    await save("Loja Exemplo");
    const categoryId = await createCategory(ana.id);

    const id = await create(ana, { apply: true });
    await expect(list(ana)).resolves.toEqual([
      {
        id,
        text: "Loja Exemplo",
        categoryId: null,
        ignoredReason: "card_bill",
        transactionCount: 1,
      },
    ]);

    const edited = await call(ana, "PUT", `/${id}`, { text: "loja", apply: true, categoryId });
    expect(edited.status).toBe(204);
    await expect(storedCorrections(ana.id)).resolves.toMatchObject([
      { category_id: categoryId, ignored_reason: null },
    ]);

    expect((await call(ana, "DELETE", `/${id}`)).status).toBe(204);
    await expect(list(ana)).resolves.toEqual([]);
    await expect(storedCorrections(ana.id)).resolves.toHaveLength(1);
  });

  it("gives the rules of a transaction, the one that wins first", async () => {
    await save("Loja Exemplo");
    const transactionId = await idOfSaved();
    const short = await create(ana, { text: "loja" });
    const long = await create(ana, { apply: true });

    const response = await call(ana, "GET", `/matching/${transactionId}`);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ruleIds: [long, short],
      categoryId: null,
      ignoredReason: "card_bill",
    });
  });

  it("answers for the transaction of another user as for one that does not exist", async () => {
    await save("Loja Exemplo");
    await create(ana, { apply: true });

    const answers = await Promise.all(
      [await idOfSaved(), crypto.randomUUID()].map((id) => call(bia, "GET", `/matching/${id}`)),
    );

    expect(answers.map(({ status }) => status)).toEqual([404, 404]);
    const [theirs, missing] = await Promise.all(answers.map(errorOf));
    expect(theirs).toEqual(missing);
  });

  it("previews what a rule finds, without saving it", async () => {
    await save("Loja Exemplo");

    const response = await call(ana, "POST", "/preview", { text: "loja" });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      found: 1,
      changes: 1,
      latest: [{ id: expect.any(String), date: "2026-03-10", amountCents: -1234 }],
    } satisfies Preview);
    await expect(list(ana)).resolves.toEqual([]);
    await expect(storedCorrections(ana.id)).resolves.toEqual([]);
  });

  it("creates a rule from a transaction, which gets its result", async () => {
    await save("Loja Exemplo");
    const transactionId = await idOfSaved();

    const id = await create(ana, { transactionId });

    await expect(list(ana)).resolves.toMatchObject([{ id, transactionCount: 1 }]);
    await expect(storedCorrections(ana.id)).resolves.toEqual([
      { transaction_id: transactionId, category_id: null, ignored_reason: "card_bill" },
    ]);
  });

  it("refuses words that the transaction does not have", async () => {
    await save("Loja Exemplo");
    const transactionId = await idOfSaved();

    const response = await call(ana, "POST", "", { ...rule, text: "mercado", transactionId });

    expect(response.status).toBe(400);
    await expect(errorOf(response)).resolves.toMatchObject({ code: "RULE_TEXT_MISMATCH" });
    await expect(list(ana)).resolves.toEqual([]);
    await expect(storedCorrections(ana.id)).resolves.toEqual([]);
  });

  it("does not make a rule from the transaction of another user", async () => {
    await save("Loja Exemplo");
    const transactionId = await idOfSaved();
    const request = (id: string) => call(bia, "POST", "", { ...rule, transactionId: id });

    const response = await request(transactionId);
    const missing = await request(crypto.randomUUID());

    expect(response.status).toBe(404);
    await expect(errorOf(response)).resolves.toEqual(await errorOf(missing));
    await expect(list(bia)).resolves.toEqual([]);
    await expect(storedCorrections(ana.id)).resolves.toEqual([]);
  });

  it("previews a rule made from a transaction", async () => {
    await save("Loja Exemplo");
    const transactionId = await idOfSaved();
    const preview = async (text: string) =>
      (await call(ana, "POST", "/preview", { text, transactionId })).json();

    await expect(preview("loja")).resolves.toMatchObject({ matches: true, found: 1, changes: 0 });
    await expect(preview("mercado")).resolves.toMatchObject({ matches: false, found: 0 });
  });

  it("does not preview against the transaction of another user", async () => {
    await save("Loja Exemplo");
    const transactionId = await idOfSaved();
    const request = (id: string) =>
      call(bia, "POST", "/preview", { text: "loja", transactionId: id });

    const response = await request(transactionId);
    const missing = await request(crypto.randomUUID());

    expect(response.status).toBe(404);
    await expect(errorOf(response)).resolves.toEqual(await errorOf(missing));
  });

  it("refuses the words of another rule", async () => {
    await create(ana);

    const response = await call(ana, "POST", "", { ...rule, text: "loja-exemplo" });

    expect(response.status).toBe(409);
    await expect(errorOf(response)).resolves.toMatchObject({ code: "RULE_TEXT_TAKEN" });
  });

  it("answers for what belongs to another user as for what does not exist", async () => {
    await save("Loja Exemplo");
    const id = await create(ana);
    const theirs = await createCategory(bia.id);
    const requests = (ruleId: string, categoryId: string) => [
      call(bia, "PUT", `/${ruleId}`, rule),
      call(bia, "DELETE", `/${ruleId}`),
      call(bia, "POST", "/preview", { text: "loja", ruleId }),
      call(ana, "POST", "", { text: "loja", apply: true, categoryId }),
    ];

    const responses = await Promise.all(requests(id, theirs));
    const missing = await Promise.all(requests(crypto.randomUUID(), crypto.randomUUID()));

    expect(responses.map(({ status }) => status)).toEqual([404, 404, 404, 404]);
    await expect(Promise.all(responses.map(errorOf))).resolves.toEqual(
      await Promise.all(missing.map(errorOf)),
    );
    await expect(list(ana)).resolves.toHaveLength(1);
    await expect(storedCorrections(ana.id)).resolves.toEqual([]);
  });

  it("shows and previews nothing of another user", async () => {
    await save("Loja Exemplo");
    await create(ana);

    await expect(list(bia)).resolves.toEqual([]);
    const preview = await call(bia, "POST", "/preview", { text: "loja" });
    await expect(preview.json()).resolves.toEqual({ found: 0, changes: 0, latest: [] });
  });

  it.each([
    ["one letter", { ...rule, text: "a" }],
    ["only punctuation", { ...rule, text: "*** - ///" }],
    ["one letter among punctuation", { ...rule, text: "- a -" }],
    ["a text too long", { ...rule, text: "a".repeat(101) }],
    ["no result", { text: "loja", apply: false }],
    ["a category and a reason", { ...rule, categoryId: crypto.randomUUID() }],
    ["no category at all", { text: "loja", apply: false, categoryId: null }],
    ["an unknown reason", { ...rule, ignoredReason: "commitment" }],
    ["no apply", { text: "loja", ignoredReason: "other" }],
    ["a user", { ...rule, userId: "someone" }],
    ["a transaction that is no ID", { ...rule, transactionId: "1" }],
  ])("refuses %s", async (_, body) => {
    const response = await call(ana, "POST", "", body);

    expect(response.status).toBe(400);
    await expect(list(ana)).resolves.toEqual([]);
  });

  it.each([
    ["POST", "/preview", { text: "a" }],
    ["POST", "/preview", { text: "loja", ruleId: "rule" }],
    ["POST", "/preview", { text: "loja", transactionId: "1" }],
    ["PUT", "/1", rule],
    ["PUT", `/${crypto.randomUUID()}`, { ...rule, transactionId: crypto.randomUUID() }],
    ["DELETE", "/1", undefined],
    ["GET", "/matching/1", undefined],
  ])("refuses an invalid %s %s", async (method, path, body) => {
    expect((await call(ana, method, path, body)).status).toBe(400);
  });

  it.each([
    ["GET", ""],
    ["POST", ""],
    ["POST", "/preview"],
    ["GET", `/matching/${crypto.randomUUID()}`],
    ["PUT", `/${crypto.randomUUID()}`],
    ["DELETE", `/${crypto.randomUUID()}`],
  ])("needs a session for %s %s", async (method, path) => {
    const body = method === "GET" ? undefined : rule;

    expect((await call({ id: "", cookie: "" }, method, path, body)).status).toBe(401);
  });
});
