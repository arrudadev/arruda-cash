import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { NotFoundError } from "@worker/platform/http/app-error";
import { describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createCategory } from "../../../../test/worker/create-category";
import { createUser } from "../../../../test/worker/create-user";
import { storedCorrections, storedTransactions } from "../../../../test/worker/stored-transactions";
import { DestinationNotFoundError } from "../categories/categories.errors";
import { type RuleResult, RulesRepository } from "./rules.repository";
import { toMatchText, toSearchText } from "./search-text";
import { type TransactionType, transactionTypes } from "./transaction-types";
import {
  type Correction,
  type ReviewReason,
  type TransactionData,
  type TransactionOrder,
  type TransactionQuery,
  TransactionsRepository,
  type TypeFilter,
} from "./transactions.repository";

const repository = new TransactionsRepository(createDatabase(env.DB));
const rules = new RulesRepository(createDatabase(env.DB));

async function addRule(userId: string, text: string, result: RuleResult, apply = false) {
  const id = crypto.randomUUID();
  await rules.create(userId, id, { text, matchText: toMatchText(text), ...result }, apply);
  return id;
}

function received(changes: Partial<TransactionData> = {}): TransactionData {
  const date = changes.date ?? "2026-03-10";
  const description = changes.description ?? "Loja Fictícia";
  return {
    pluggyTransactionId: crypto.randomUUID(),
    date,
    occurredAt: new Date(`${date}T03:00:00Z`),
    amountCents: -1000,
    description,
    searchText: toSearchText(description),
    matchText: toMatchText(description),
    installmentNumber: null,
    installmentTotal: null,
    ...changes,
  };
}

function query(changes: Partial<TransactionQuery> = {}): TransactionQuery {
  return { view: "all", month: "2026-03", limit: 25, offset: 0, ...changes };
}

async function scenario() {
  const [owner, other] = [await createUser(), await createUser()];
  const [account, otherAccount] = [await createAccount(owner), await createAccount(other)];
  return { owner, other, account, otherAccount };
}

async function onlyStored(userId: string) {
  const [stored, ...others] = await storedTransactions(userId);
  if (!stored || others.length) {
    throw new Error("Expected one transaction");
  }
  return stored;
}

async function sourcesOf(userId: string) {
  const { results } = await env.DB.prepare(
    "SELECT source, rule_id FROM transaction_correction WHERE user_id = ?",
  )
    .bind(userId)
    .all<{ source: string; rule_id: string | null }>();
  return results;
}

async function correctionRows(userId: string) {
  const { results } = await env.DB.prepare("SELECT * FROM transaction_correction WHERE user_id = ?")
    .bind(userId)
    .all();
  return results;
}

function change(id: string, column: "missing_since" | "kept_at" | "last_seen_at", value: number) {
  return env.DB.prepare(`UPDATE bank_transaction SET ${column} = ? WHERE id = ?`)
    .bind(value, id)
    .run();
}

async function reviewScenario() {
  const people = await scenario();
  await repository.savePage(people.owner, people.account.id, "run-1", [received()]);
  const { id } = await onlyStored(people.owner);
  await change(id, "missing_since", 1000);
  return { ...people, id };
}

const noSummary = {
  spentCents: 0,
  expenses: 0,
  refundCents: 0,
  refunds: 0,
  ignored: 0,
  review: 0,
};

const descriptionsOf = ({ items }: { items: { description: string }[] }) =>
  items.map(({ description }) => description);

describe("savePage", () => {
  it("saves every field", async () => {
    const { owner, account } = await scenario();
    const installment = received({ installmentNumber: 2, installmentTotal: 10 });
    const refund = received({ amountCents: 550, description: `Aspas " ' e \\ emoji 🙂` });

    await repository.savePage(owner, account.id, "run-1", [installment, refund]);

    const common = {
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      user_id: owner,
      account_id: account.id,
      date: "2026-03-10",
      occurred_at: Date.parse("2026-03-10T03:00:00Z"),
      first_seen_run_id: "run-1",
      last_seen_run_id: "run-1",
      last_seen_at: expect.any(Number),
      own_description: null,
      own_search_text: null,
      own_month: null,
      month: "2026-03",
      missing_since: null,
      kept_at: null,
      created_at: expect.any(Number),
      updated_at: expect.any(Number),
    };
    await expect(storedTransactions(owner)).resolves.toEqual([
      {
        ...common,
        pluggy_transaction_id: installment.pluggyTransactionId,
        amount_cents: -1000,
        description: "Loja Fictícia",
        search_text: "loja ficticia",
        match_text: "loja ficticia",
        installment_number: 2,
        installment_total: 10,
      },
      {
        ...common,
        pluggy_transaction_id: refund.pluggyTransactionId,
        amount_cents: 550,
        description: refund.description,
        search_text: refund.searchText,
        match_text: refund.matchText,
        installment_number: null,
        installment_total: null,
      },
    ]);
  });

  it("saves a full page at once", async () => {
    const { owner, account } = await scenario();

    await repository.savePage(
      owner,
      account.id,
      "run-1",
      Array.from({ length: 500 }, () => received()),
    );

    await expect(storedTransactions(owner)).resolves.toHaveLength(500);
  });

  it("accepts a page with nothing to save", async () => {
    const { owner, account } = await scenario();

    await repository.savePage(owner, account.id, "run-1", []);

    await expect(storedTransactions(owner)).resolves.toEqual([]);
  });

  it("updates a transaction that it already has, and clears its marks", async () => {
    const { owner, account } = await scenario();
    const first = received();
    await repository.savePage(owner, account.id, "run-1", [first]);
    const before = await onlyStored(owner);
    await change(before.id, "missing_since", 1000);
    await change(before.id, "kept_at", 1000);

    await repository.savePage(owner, account.id, "run-2", [
      received({
        pluggyTransactionId: first.pluggyTransactionId,
        date: "2026-03-12",
        amountCents: -2000,
        description: "Loja Renomeada",
        installmentNumber: 1,
        installmentTotal: 2,
      }),
    ]);

    await expect(onlyStored(owner)).resolves.toEqual({
      ...before,
      date: "2026-03-12",
      occurred_at: Date.parse("2026-03-12T03:00:00Z"),
      amount_cents: -2000,
      description: "Loja Renomeada",
      search_text: "loja renomeada",
      match_text: "loja renomeada",
      installment_number: 1,
      installment_total: 2,
      last_seen_run_id: "run-2",
      last_seen_at: expect.any(Number),
      updated_at: expect.any(Number),
    });
  });

  it("keeps apart the same Pluggy ID of two users", async () => {
    const { owner, other, account, otherAccount } = await scenario();
    const transaction = received();
    await repository.savePage(owner, account.id, "run-1", [transaction]);
    const before = await storedTransactions(owner);

    await repository.savePage(other, otherAccount.id, "run-2", [
      { ...transaction, description: "Outra" },
    ]);

    await expect(storedTransactions(owner)).resolves.toEqual(before);
    await expect(storedTransactions(other)).resolves.toMatchObject([{ description: "Outra" }]);
  });

  it("refuses to save in the account of another user", async () => {
    const { owner, other, account } = await scenario();

    await expect(repository.savePage(other, account.id, "run-1", [received()])).rejects.toThrow();

    await expect(storedTransactions(other)).resolves.toEqual([]);
    await expect(storedTransactions(owner)).resolves.toEqual([]);
  });

  it("loses its transactions when the account is deleted", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [received()]);

    await env.DB.prepare("DELETE FROM bank_account WHERE id = ?").bind(account.id).run();

    await expect(storedTransactions(owner)).resolves.toEqual([]);
  });
});

describe("savePage with rules", () => {
  const byRule = (categoryId: string | null, ignoredReason: string | null, ruleId: string) => ({
    source: "rule",
    rule_id: ruleId,
    category_id: categoryId,
    ignored_reason: ignoredReason,
  });

  async function correctionsOf(userId: string) {
    const { results } = await env.DB.prepare(
      `SELECT t.description, c.source, c.rule_id, c.category_id, c.ignored_reason
       FROM transaction_correction AS c JOIN bank_transaction AS t ON t.id = c.transaction_id
       WHERE c.user_id = ? ORDER BY t.description`,
    )
      .bind(userId)
      .all();
    return results;
  }

  it("gives what is new the result of the best rule, in the same batch", async () => {
    const { owner, account } = await scenario();
    const category = await createCategory(owner);
    const store = await addRule(owner, "loja", { categoryId: category });
    const bill = await addRule(owner, "pagamento fatura", { ignoredReason: "card_bill" });

    await repository.savePage(owner, account.id, "run-1", [
      received({ description: "Loja Exemplo" }),
      received({ description: "PAGAMENTO-FATURA" }),
      received({ description: "Outra" }),
    ]);

    await expect(correctionsOf(owner)).resolves.toEqual([
      { description: "Loja Exemplo", ...byRule(category, null, store) },
      { description: "PAGAMENTO-FATURA", ...byRule(null, "card_bill", bill) },
    ]);
  });

  it("does not change what an earlier run saw first, even with no category", async () => {
    const { owner, account } = await scenario();
    const old = received();
    await repository.savePage(owner, account.id, "run-1", [old]);
    const id = await addRule(owner, "loja", { ignoredReason: "other" });

    await repository.savePage(owner, account.id, "run-2", [
      old,
      received({ description: "Loja Nova" }),
    ]);

    await expect(correctionsOf(owner)).resolves.toEqual([
      { description: "Loja Nova", ...byRule(null, "other", id) },
    ]);
  });

  it("does not give a rule created meanwhile to what a repeated page had already saved", async () => {
    const { owner, account } = await scenario();
    const page = [received()];
    await repository.savePage(owner, account.id, "run-1", page);
    await addRule(owner, "loja", { ignoredReason: "other" });

    await repository.savePage(owner, account.id, "run-1", page);

    await expect(correctionsOf(owner)).resolves.toEqual([]);
  });

  it("changes nothing when the same page is saved again, whatever the rules are now", async () => {
    const { owner, account } = await scenario();
    const page = [received({ description: "Loja A" }), received({ description: "Loja B" })];
    const first = await addRule(owner, "loja", { ignoredReason: "other" });
    await repository.savePage(owner, account.id, "run-1", page);
    const [a] = await storedTransactions(owner);
    await repository.correct(owner, a?.id ?? "", { categoryId: null });
    await addRule(owner, "loja b", { ignoredReason: "returned" });
    const before = await correctionsOf(owner);

    await repository.savePage(owner, account.id, "run-1", page);

    await expect(correctionsOf(owner)).resolves.toEqual(before);
    expect(before).toEqual([
      expect.objectContaining({ description: "Loja A", source: "user" }),
      { description: "Loja B", ...byRule(null, "other", first) },
    ]);
  });

  it("does not use the rules of another user", async () => {
    const { owner, other, otherAccount } = await scenario();
    await addRule(owner, "loja", { ignoredReason: "other" });

    await repository.savePage(other, otherAccount.id, "run-1", [received()]);

    await expect(correctionsOf(other)).resolves.toEqual([]);
  });
});

describe("search", () => {
  it("returns the month, from the newest to the oldest", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [
      received({ date: "2026-03-01", description: "First day" }),
      received({ date: "2026-02-28", description: "Month before" }),
      received({ date: "2026-03-31", description: "Last day" }),
      received({ date: "2026-04-01", description: "Month after" }),
      received({
        date: "2026-03-31",
        occurredAt: new Date("2026-03-31T18:00:00Z"),
        description: "Later that day",
      }),
    ]);

    const result = await repository.search(owner, query());

    expect(descriptionsOf(result)).toEqual(["Later that day", "Last day", "First day"]);
    expect(result).toMatchObject({ counts: { all: 3, review: 3, ignored: 0 }, hasAny: true });
  });

  it("returns only the fields of the list", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [
      received({ installmentNumber: 1, installmentTotal: 3 }),
    ]);

    const { items } = await repository.search(owner, query());

    expect(items).toEqual([
      {
        id: expect.any(String),
        date: "2026-03-10",
        description: "Loja Fictícia",
        ownDescription: null,
        ownMonth: null,
        amountCents: -1000,
        accountId: account.id,
        installmentNumber: 1,
        installmentTotal: 3,
        missingSince: null,
        categoryId: null,
        ignoredReason: null,
      },
    ]);
  });

  it("goes through the pages without repeating or skipping", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(
      owner,
      account.id,
      "run-1",
      Array.from({ length: 5 }, () => received()),
    );

    const pages = await Promise.all(
      [0, 2, 4, 6].map((offset) => repository.search(owner, query({ limit: 2, offset }))),
    );

    expect(pages.map(({ items }) => items.length)).toEqual([2, 2, 1, 0]);
    expect(new Set(pages.flatMap(({ items }) => items.map(({ id }) => id))).size).toBe(5);
    expect(pages.every(({ counts }) => counts.all === 5)).toBe(true);
  });

  it("returns what is in review from every month", async () => {
    const { owner, account, id } = await reviewScenario();
    await repository.savePage(owner, account.id, "run-1", [received(), received()]);

    const result = await repository.search(owner, query({ view: "review", month: "2020-01" }));

    expect(result.items).toMatchObject([{ id, missingSince: new Date(1000) }]);
    expect(result.counts).toEqual({ all: 0, review: 1, ignored: 0, missing: 1 });
  });

  it("filters the items and the counts by account", async () => {
    const { owner, id } = await reviewScenario();
    const second = await createAccount(owner);
    await repository.savePage(owner, second.id, "run-1", [received({ description: "Second" })]);

    const result = await repository.search(owner, query({ accountId: second.id }));

    expect(descriptionsOf(result)).toEqual(["Second"]);
    expect(result.counts).toEqual({ all: 1, review: 1, ignored: 0, missing: 0 });
    const everything = await repository.search(owner, query());
    expect(everything.counts).toEqual({ all: 2, review: 2, ignored: 0, missing: 1 });
    expect(everything.items.map((item) => item.id)).toContain(id);
  });

  it.each([
    ["ficticia", ["Loja Fictícia"]],
    ["100%", ["Desconto 100%"]],
    ["a_b", ["Código a_b"]],
    ["%", ["Desconto 100%"]],
    ["_", ["Código a_b"]],
    ["o", ["Código a_b", "Desconto 100%", "Loja Fictícia"]],
    ["nada", []],
  ])("finds %j as text", async (searchText, descriptions) => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [
      received(),
      received({ description: "Desconto 100%" }),
      received({ description: "Código a_b" }),
    ]);

    const result = await repository.search(owner, query({ searchText }));

    expect(descriptionsOf(result).sort()).toEqual(descriptions);
    expect(result.counts.all).toBe(descriptions.length);
    expect(result.hasAny).toBe(true);
  });

  /** One transaction with a category, one that does not count, one untouched and one ignored a month before. */
  async function correctedScenario() {
    const people = await scenario();
    await repository.savePage(people.owner, people.account.id, "run-1", [
      received({ description: "Categorized" }),
      received({ description: "Ignored" }),
      received({ description: "Untouched" }),
      received({ description: "Ignored before", date: "2026-02-10" }),
    ]);
    const stored = await storedTransactions(people.owner);
    const idOf = (description: string) =>
      stored.find((transaction) => transaction.description === description)?.id ?? "";
    const category = await createCategory(people.owner);
    await repository.correct(people.owner, idOf("Categorized"), { categoryId: category });
    for (const description of ["Ignored", "Ignored before"]) {
      await repository.correct(people.owner, idOf(description), { ignoredReason: "card_bill" });
    }
    return { ...people, category };
  }

  it("returns what was corrected, leaving the ignored ones to their own tab", async () => {
    const { owner, category } = await correctedScenario();

    const { items, counts } = await repository.search(owner, query());

    expect(
      Object.fromEntries(
        items.map(({ description, categoryId, ignoredReason }) => [
          description,
          [categoryId, ignoredReason],
        ]),
      ),
    ).toEqual({
      Categorized: [category, null],
      Untouched: [null, null],
    });
    expect(counts).toEqual({ all: 2, review: 1, ignored: 1, missing: 0 });
  });

  it("lists only the ignored ones of the month", async () => {
    const { owner } = await correctedScenario();

    const result = await repository.search(owner, query({ view: "ignored" }));

    expect(descriptionsOf(result)).toEqual(["Ignored"]);
    expect(result.counts).toEqual({ all: 2, review: 1, ignored: 1, missing: 0 });
  });

  it("filters the items and the counts by category", async () => {
    const { owner, category } = await correctedScenario();

    const result = await repository.search(owner, query({ category }));

    expect(descriptionsOf(result)).toEqual(["Categorized"]);
    expect(result.counts).toEqual({ all: 1, review: 0, ignored: 1, missing: 0 });
  });

  it("finds without category what has no reason not to count either", async () => {
    const { owner } = await correctedScenario();

    const result = await repository.search(owner, query({ category: "none" }));

    expect(descriptionsOf(result)).toEqual(["Untouched"]);
    expect(result.counts).toEqual({ all: 1, review: 1, ignored: 1, missing: 0 });
  });

  // Nothing ignored has a category, so a filter by one would always leave the tab empty.
  it.each([
    ["a category", undefined],
    ["none", "none"],
  ])("lists the ignored ones whatever the filter, here %s", async (_, filter) => {
    const { owner, category } = await correctedScenario();

    const result = await repository.search(
      owner,
      query({ view: "ignored", category: filter ?? category }),
    );

    expect(descriptionsOf(result)).toEqual(["Ignored"]);
  });

  it("does not return, count or tell about the transactions of another user", async () => {
    const { owner, other, account } = await reviewScenario();
    const category = await createCategory(owner);
    const nothing = {
      items: [],
      counts: { all: 0, review: 0, ignored: 0, missing: 0 },
      found: { spentCents: 0, uncounted: 0 },
      hasAny: false,
      monthSummary: noSummary,
    };

    await expect(repository.search(other, query())).resolves.toEqual(nothing);
    await expect(repository.search(other, query({ view: "review" }))).resolves.toEqual(nothing);
    await expect(repository.search(other, query({ accountId: account.id }))).resolves.toEqual(
      nothing,
    );
    for (const changes of [{ view: "ignored" as const }, { category }, { category: "none" }]) {
      await expect(repository.search(other, query(changes))).resolves.toEqual(nothing);
    }
  });
});

describe("search totals", () => {
  /**
   * In March, two expenses and a refund that count, one ignored, one in review and one both. February has
   * one more expense.
   */
  async function monthScenario() {
    const people = await scenario();
    const spent = (description: string, amountCents: number, date = "2026-03-10") =>
      received({ description, amountCents, date });
    await repository.savePage(people.owner, people.account.id, "run-1", [
      spent("Mercado", -30000),
      spent("Posto", -12000, "2026-03-09"),
      spent("Estorno", 4000),
      spent("Fatura", -90000),
      spent("Sumido", -7000),
      spent("Sumido e ignorado", -500, "2026-03-08"),
      spent("Fevereiro", -100, "2026-02-10"),
    ]);
    const stored = await storedTransactions(people.owner);
    const idOf = (description: string) =>
      stored.find((row) => row.description === description)?.id ?? "";
    const category = await createCategory(people.owner);
    await repository.correct(people.owner, idOf("Mercado"), { categoryId: category });
    for (const description of ["Fatura", "Sumido e ignorado"]) {
      await repository.correct(people.owner, idOf(description), { ignoredReason: "card_bill" });
    }
    for (const description of ["Sumido", "Sumido e ignorado"]) {
      await change(idOf(description), "missing_since", 1000);
    }
    return { ...people, category, idOf };
  }

  const march = {
    spentCents: 38000,
    expenses: 2,
    refundCents: 4000,
    refunds: 1,
    ignored: 2,
    review: 1,
  };

  it("adds expenses less refunds, with and without category, but not what is left out", async () => {
    const { owner } = await monthScenario();

    await expect(repository.search(owner, query())).resolves.toMatchObject({
      monthSummary: march,
    });
  });

  it("is negative when more came back than was spent", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [
      received({ amountCents: -1000 }),
      received({ amountCents: 2500 }),
    ]);

    await expect(repository.search(owner, query())).resolves.toMatchObject({
      monthSummary: { spentCents: -1500, expenses: 1, refundCents: 2500, refunds: 1 },
    });
  });

  it("has nothing in a month without transactions", async () => {
    const { owner } = await monthScenario();

    await expect(repository.search(owner, query({ month: "2026-04" }))).resolves.toMatchObject({
      monthSummary: noSummary,
    });
  });

  it.each<[string, Partial<TransactionQuery>]>([
    ["the text", { searchText: "posto" }],
    ["an account", { accountId: crypto.randomUUID() }],
    ["a category", { category: "none" }],
    ["the tab of the ignored", { view: "ignored" }],
    ["the tab of the review", { view: "review" }],
    ["the page", { limit: 1, offset: 1 }],
  ])("keeps the total of the month whatever %s", async (_, changes) => {
    const { owner } = await monthScenario();

    const { monthSummary } = await repository.search(owner, query(changes));

    expect(monthSummary).toEqual(march);
  });

  it.each<[string, Partial<TransactionQuery>, number, number]>([
    ["nothing", {}, 38000, 1],
    ["the text", { searchText: "posto" }, 12000, 0],
    ["the text of a refund", { searchText: "estorno" }, -4000, 0],
    ["the text of what is in review", { searchText: "sumido" }, 0, 1],
    ["what has no category", { category: "none" }, 8000, 1],
    ["the tab of the ignored", { view: "ignored" }, 0, 2],
    ["the tab of the review", { view: "review" }, 8000, 2],
    ["the page", { limit: 1, offset: 1 }, 38000, 1],
  ])(
    "adds what is listed with %s, leaving out what does not count",
    async (_, changes, spentCents, uncounted) => {
      const { owner } = await monthScenario();

      const { found } = await repository.search(owner, query(changes));

      expect(found).toEqual({ spentCents, uncounted });
    },
  );

  it("adds what is listed with a category, an account or a type", async () => {
    const { owner, category } = await monthScenario();
    const second = await createAccount(owner);
    await repository.savePage(owner, second.id, "run-1", [
      received({ amountCents: -300, installmentNumber: 1, installmentTotal: 2 }),
    ]);
    const foundWith = async (changes: Partial<TransactionQuery>) =>
      (await repository.search(owner, query(changes))).found.spentCents;

    await expect(foundWith({ category })).resolves.toBe(30000);
    await expect(foundWith({ accountId: second.id })).resolves.toBe(300);
    await expect(
      foundWith({ typeFilter: { type: "installments", commitmentIds: [] } }),
    ).resolves.toBe(300);
    await expect(
      foundWith({ typeFilter: { type: "commitments", commitmentIds: [category] } }),
    ).resolves.toBe(30300);
  });

  it("does not add the transactions of another user", async () => {
    const { owner, other, otherAccount } = await monthScenario();
    await repository.savePage(other, otherAccount.id, "run-1", [received({ amountCents: -250 })]);

    await expect(repository.search(other, query())).resolves.toMatchObject({
      found: { spentCents: 250, uncounted: 0 },
      monthSummary: { ...noSummary, spentCents: 250, expenses: 1 },
    });
    await expect(repository.search(owner, query())).resolves.toMatchObject({ monthSummary: march });
  });
});

describe("search review", () => {
  async function pendingScenario() {
    const people = await scenario();
    const { owner, account } = people;
    const spent = (description: string, date: string, amountCents: number) =>
      received({ description, date, amountCents });
    await repository.savePage(owner, account.id, "run-1", [
      spent("Gone", "2026-03-12", -100),
      spent("Gone categorized", "2026-03-11", -200),
      spent("Loose", "2026-03-10", -400),
      spent("Ignored", "2026-03-09", -800),
      spent("Categorized", "2026-03-08", -1600),
      spent("Gone in February", "2026-02-11", -3200),
      spent("Loose in February", "2026-02-10", -6400),
    ]);
    const stored = await storedTransactions(owner);
    const idOf = (description: string) =>
      stored.find((row) => row.description === description)?.id ?? "";
    const category = await createCategory(owner);
    for (const description of ["Gone categorized", "Categorized"]) {
      await repository.correct(owner, idOf(description), { categoryId: category });
    }
    await repository.correct(owner, idOf("Ignored"), { ignoredReason: "other" });
    for (const description of ["Gone", "Gone categorized", "Gone in February"]) {
      await change(idOf(description), "missing_since", 1000);
    }
    return { ...people, category, idOf };
  }

  const review = (changes: Partial<TransactionQuery> = {}) => query({ view: "review", ...changes });

  it("has what is without category in the month and what the bank stopped sending in any, once", async () => {
    const { owner } = await pendingScenario();

    const result = await repository.search(owner, review());

    expect(descriptionsOf(result)).toEqual([
      "Gone",
      "Gone categorized",
      "Loose",
      "Gone in February",
    ]);
    expect(result.counts).toMatchObject({ review: 4, missing: 3 });
  });

  it.each<[ReviewReason, string[], number]>([
    ["missing", ["Gone", "Gone categorized", "Gone in February"], 0],
    ["uncategorized", ["Loose"], 400],
  ])("narrows to the %s", async (reviewReason, expected, spentCents) => {
    const { owner } = await pendingScenario();

    const result = await repository.search(owner, review({ reviewReason }));

    expect(descriptionsOf(result)).toEqual(expected);
    expect(result.counts).toMatchObject({ review: expected.length, missing: 3 });
    expect(result.found).toEqual({
      spentCents,
      uncounted: reviewReason === "missing" ? 3 : 0,
    });
  });

  it("takes what has no category from the month in which it counts", async () => {
    const { owner, idOf } = await pendingScenario();
    const uncategorized = async (month: string) =>
      descriptionsOf(
        await repository.search(owner, review({ month, reviewReason: "uncategorized" })),
      );

    await expect(uncategorized("2026-02")).resolves.toEqual(["Loose in February"]);
    await repository.moveToMonth(owner, idOf("Loose in February"), "2026-03");

    await expect(uncategorized("2026-02")).resolves.toEqual([]);
    await expect(uncategorized("2026-03")).resolves.toEqual(["Loose", "Loose in February"]);
  });

  it.each<[string, Correction]>([
    ["a reason not to count", { ignoredReason: "other" }],
    ["a category", { categoryId: "" }],
  ])("loses one that gets %s", async (_, correction) => {
    const { owner, category, idOf } = await pendingScenario();

    await repository.correct(
      owner,
      idOf("Loose"),
      "categoryId" in correction ? { categoryId: category } : correction,
    );

    const result = await repository.search(owner, review());
    expect(descriptionsOf(result)).toEqual(["Gone", "Gone categorized", "Gone in February"]);
    expect(result.counts.review).toBe(3);
  });

  it("follows the filters in both of them", async () => {
    const { owner, category } = await pendingScenario();

    const withText = await repository.search(owner, review({ searchText: "february" }));
    const withCategory = await repository.search(owner, review({ category }));

    expect(descriptionsOf(withText)).toEqual(["Gone in February"]);
    expect(descriptionsOf(withCategory)).toEqual(["Gone categorized"]);
    expect(withCategory.counts).toMatchObject({ review: 1, missing: 1 });
  });

  it.each([undefined, "missing", "uncategorized"] as const)(
    "has nothing of another user, narrowed to %s",
    async (reviewReason) => {
      const { other } = await pendingScenario();

      const result = await repository.search(other, review({ reviewReason }));

      expect(result.items).toEqual([]);
      expect(result.counts).toEqual({ all: 0, review: 0, ignored: 0, missing: 0 });
      expect(result.found).toEqual({ spentCents: 0, uncounted: 0 });
    },
  );
});

describe("search sorted", () => {
  type Direction = TransactionOrder["direction"];

  // Saved from the oldest, so that the order without a sort is the opposite of the one of the list.
  async function saveOnSuccessiveDays(
    userId: string,
    accountId: string,
    changes: Partial<TransactionData>[],
  ) {
    await repository.savePage(
      userId,
      accountId,
      "run-1",
      changes.map((change, index) =>
        received({ date: `2026-03-${String(index + 1).padStart(2, "0")}`, ...change }),
      ),
    );
  }

  async function idOf(userId: string, description: string) {
    const stored = await storedTransactions(userId);
    return stored.find((transaction) => transaction.description === description)?.id ?? "";
  }

  const sorted = async (userId: string, order: TransactionOrder) =>
    descriptionsOf(await repository.search(userId, query({ order })));

  it.each<[Direction, string[]]>([
    ["asc", ["abacaxi", "Água", "Zzz do banco", "BANANA", "Caju"]],
    ["desc", ["Caju", "BANANA", "Zzz do banco", "Água", "abacaxi"]],
  ])("sorts by the description shown, without accents or case, %s", async (direction, expected) => {
    const { owner, account } = await scenario();
    await saveOnSuccessiveDays(owner, account.id, [
      { description: "Caju" },
      { description: "Zzz do banco" },
      { description: "BANANA" },
      { description: "abacaxi" },
      { description: "Água" },
    ]);
    // Shown as "Aluguel", which goes between "Água" and "BANANA".
    await repository.rename(owner, await idOf(owner, "Zzz do banco"), {
      description: "Aluguel",
      searchText: "aluguel",
    });

    await expect(sorted(owner, { key: "description", direction })).resolves.toEqual(expected);
  });

  it("sorts by description without the blanks that the screen does not show", async () => {
    const { owner, account } = await scenario();
    await saveOnSuccessiveDays(owner, account.id, [
      { description: "  Caju" },
      { description: "abacaxi" },
      { description: "\t\n\u00a0Banana" },
    ]);

    await expect(sorted(owner, { key: "description", direction: "asc" })).resolves.toEqual([
      "abacaxi",
      "\t\n\u00a0Banana",
      "  Caju",
    ]);
  });

  it.each<[Direction, string[]]>([
    ["desc", ["Big expense", "Small expense", "Small refund", "Big refund"]],
    ["asc", ["Big refund", "Small refund", "Small expense", "Big expense"]],
  ])("sorts by amount, with the refunds at the other end, %s", async (direction, expected) => {
    const { owner, account } = await scenario();
    await saveOnSuccessiveDays(owner, account.id, [
      { description: "Small refund", amountCents: 100 },
      { description: "Big expense", amountCents: -5000 },
      { description: "Big refund", amountCents: 5000 },
      { description: "Small expense", amountCents: -100 },
    ]);

    await expect(sorted(owner, { key: "amount", direction })).resolves.toEqual(expected);
  });

  it.each<[Direction, string[]]>([
    ["asc", ["Second newer", "Second older", "First"]],
    ["desc", ["First", "Second newer", "Second older"]],
  ])("sorts by the order of the accounts that it receives, %s", async (direction, expected) => {
    const { owner, account } = await scenario();
    const another = await createAccount(owner);
    await saveOnSuccessiveDays(owner, account.id, [{ description: "First" }]);
    await saveOnSuccessiveDays(owner, another.id, [
      { description: "Second older", date: "2026-03-02" },
      { description: "Second newer", date: "2026-03-03" },
    ]);

    await expect(
      sorted(owner, { key: "account", direction, ids: [another.id, account.id] }),
    ).resolves.toEqual(expected);
  });

  async function categorizedScenario() {
    const people = await scenario();
    const { owner, account } = people;
    await saveOnSuccessiveDays(owner, account.id, [
      { description: "Zoo older" },
      { description: "Bar" },
      { description: "Zoo newer" },
      { description: "Never corrected" },
      { description: "No category by hand" },
      { description: "Ignored older" },
      { description: "Ignored newer" },
    ]);
    const [bar, zoo] = [await createCategory(owner), await createCategory(owner)];
    for (const [description, categoryId] of [
      ["Bar", bar],
      ["Zoo older", zoo],
      ["Zoo newer", zoo],
      ["No category by hand", null],
    ] as const) {
      await repository.correct(owner, await idOf(owner, description), { categoryId });
    }
    for (const description of ["Ignored older", "Ignored newer"]) {
      await repository.correct(owner, await idOf(owner, description), { ignoredReason: "other" });
    }
    return { ...people, ids: [bar, zoo] };
  }

  const uncategorized = ["No category by hand", "Never corrected"];
  const ignored = ["Ignored newer", "Ignored older"];

  it.each<[Direction, string[]]>([
    ["asc", ["Bar", "Zoo newer", "Zoo older", ...uncategorized]],
    ["desc", ["Zoo newer", "Zoo older", "Bar", ...uncategorized]],
  ])("sorts by category, then what has none, %s", async (direction, expected) => {
    const { owner, ids } = await categorizedScenario();

    await expect(sorted(owner, { key: "category", direction, ids })).resolves.toEqual(expected);
  });

  // Only what waits for review lists the ignored together with the others.
  it("puts the ignored after what has no category", async () => {
    const { owner, ids } = await categorizedScenario();
    await env.DB.prepare("UPDATE bank_transaction SET missing_since = 1000 WHERE user_id = ?")
      .bind(owner)
      .run();

    const result = await repository.search(
      owner,
      query({ view: "review", order: { key: "category", direction: "asc", ids } }),
    );

    expect(descriptionsOf(result)).toEqual([
      "Bar",
      "Zoo newer",
      "Zoo older",
      ...uncategorized,
      ...ignored,
    ]);
  });

  it("sorts the ignored ones by the newest when asked for their category", async () => {
    const { owner, ids } = await categorizedScenario();

    const result = await repository.search(
      owner,
      query({ view: "ignored", order: { key: "category", direction: "asc", ids } }),
    );

    expect(descriptionsOf(result)).toEqual(ignored);
  });

  it.each<Direction>(["asc", "desc"])(
    "puts the newest first among the equal ones, %s",
    async (direction) => {
      const { owner, account } = await scenario();
      await saveOnSuccessiveDays(owner, account.id, [{}, {}, {}]);
      const newestFirst = ["2026-03-03", "2026-03-02", "2026-03-01"];
      const orders: TransactionOrder[] = [
        { key: "description", direction },
        { key: "amount", direction },
        { key: "account", direction, ids: [account.id] },
        { key: "category", direction, ids: [] },
      ];

      for (const order of orders) {
        const { items } = await repository.search(owner, query({ order }));
        expect(items.map(({ date }) => date)).toEqual(newestFirst);
      }
    },
  );

  it.each(["date", "description", "amount", "account", "category"] as const)(
    "sorts the whole list by %s before cutting it into pages",
    async (key) => {
      const { owner, account } = await scenario();
      const another = await createAccount(owner);
      const changes = (from: number) =>
        Array.from({ length: 6 }, (_, index) => ({
          description: `Loja ${(from + index) % 3}`,
          amountCents: -100 * ((from + index) % 4) - 100,
        }));
      await saveOnSuccessiveDays(owner, account.id, changes(0));
      await saveOnSuccessiveDays(owner, another.id, changes(1));
      const category = await createCategory(owner);
      for (const { id } of (await storedTransactions(owner)).slice(0, 5)) {
        await repository.correct(owner, id, { categoryId: category });
      }
      const order: TransactionOrder =
        key === "category" || key === "account"
          ? {
              key,
              direction: "asc",
              ids: key === "account" ? [another.id, account.id] : [category],
            }
          : { key, direction: "asc" };

      const whole = await repository.search(owner, query({ order }));
      const pages = await Promise.all(
        [0, 5, 10].map((offset) => repository.search(owner, query({ order, limit: 5, offset }))),
      );

      const idsOf = ({ items }: typeof whole) => items.map(({ id }) => id);
      expect(pages.flatMap(idsOf)).toEqual(idsOf(whole));
      expect(new Set(idsOf(whole)).size).toBe(12);
    },
  );

  it.each<[Direction, string[]]>([
    ["asc", ["Oldest", "Early", "Late", "Newest"]],
    ["desc", ["Newest", "Late", "Early", "Oldest"]],
  ])(
    "sorts by date, and within a day by the instant of the bank, %s",
    async (direction, expected) => {
      const { owner, account } = await scenario();
      const at = (description: string, date: string, time: string) =>
        received({ description, date, occurredAt: new Date(`${date}T${time}:00Z`) });
      await repository.savePage(owner, account.id, "run-1", [
        at("Late", "2026-03-10", "15:00"),
        at("Newest", "2026-03-11", "03:00"),
        at("Oldest", "2026-03-09", "03:00"),
        at("Early", "2026-03-10", "09:00"),
      ]);

      await expect(sorted(owner, { key: "date", direction })).resolves.toEqual(expected);
    },
  );

  it("does not list or sort by what belongs to another user", async () => {
    const { owner, other, account, otherAccount } = await scenario();
    await saveOnSuccessiveDays(owner, account.id, [{ description: "B" }, { description: "C" }]);
    await saveOnSuccessiveDays(other, otherAccount.id, [{ description: "A", amountCents: -9999 }]);
    const [mine, theirs] = [await createCategory(owner), await createCategory(other)];
    await repository.correct(owner, await idOf(owner, "B"), { categoryId: mine });
    await repository.correct(other, await idOf(other, "A"), { categoryId: theirs });
    const orders: TransactionOrder[] = [
      { key: "date", direction: "asc" },
      { key: "description", direction: "asc" },
      { key: "amount", direction: "desc" },
      { key: "account", direction: "asc", ids: [otherAccount.id, account.id] },
      { key: "category", direction: "asc", ids: [theirs, mine] },
    ];

    for (const order of orders) {
      const result = await repository.search(owner, query({ order }));
      expect(descriptionsOf(result).sort()).toEqual(["B", "C"]);
      expect(result.counts.all).toBe(2);
    }
    await expect(
      sorted(owner, { key: "category", direction: "asc", ids: [theirs, mine] }),
    ).resolves.toEqual(["B", "C"]);
  });
});

describe("keep", () => {
  it("takes the transaction out of review and remembers the choice", async () => {
    const { owner, id } = await reviewScenario();

    await expect(repository.keep(owner, id)).resolves.toBe(true);

    await expect(onlyStored(owner)).resolves.toMatchObject({
      missing_since: null,
      kept_at: expect.any(Number),
    });
  });

  it("does not change what is not in review", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [received()]);
    const before = await onlyStored(owner);

    await expect(repository.keep(owner, before.id)).resolves.toBe(false);

    await expect(onlyStored(owner)).resolves.toEqual(before);
  });

  it("does not change the transaction of another user", async () => {
    const { owner, other, id } = await reviewScenario();
    const before = await onlyStored(owner);

    await expect(repository.keep(other, id)).resolves.toBe(false);

    await expect(onlyStored(owner)).resolves.toEqual(before);
  });
});

describe("remove", () => {
  it("deletes only that transaction", async () => {
    const { owner, account, id } = await reviewScenario();
    await repository.savePage(owner, account.id, "run-1", [received({ description: "Fica" })]);

    await expect(repository.remove(owner, id)).resolves.toBe(true);

    await expect(onlyStored(owner)).resolves.toMatchObject({ description: "Fica" });
  });

  it("does not delete what is not in review", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [received()]);
    const { id } = await onlyStored(owner);

    await expect(repository.remove(owner, id)).resolves.toBe(false);

    await expect(storedTransactions(owner)).resolves.toHaveLength(1);
  });

  it("does not delete the transaction of another user", async () => {
    const { owner, other, id } = await reviewScenario();

    await expect(repository.remove(other, id)).resolves.toBe(false);

    await expect(storedTransactions(owner)).resolves.toHaveLength(1);
  });
});

describe("correct", () => {
  async function correctable() {
    const people = await scenario();
    await repository.savePage(people.owner, people.account.id, "run-1", [received()]);
    const { id } = await onlyStored(people.owner);
    return { ...people, id, category: await createCategory(people.owner) };
  }

  const categorized = (id: string, categoryId: string) => ({
    transaction_id: id,
    category_id: categoryId,
    ignored_reason: null,
  });

  it("gives a category, and replaces it with the reason not to count", async () => {
    const { owner, id, category } = await correctable();

    await expect(repository.correct(owner, id, { categoryId: category })).resolves.toBe(true);
    await expect(storedCorrections(owner)).resolves.toEqual([categorized(id, category)]);

    await expect(repository.correct(owner, id, { ignoredReason: "returned" })).resolves.toBe(true);
    await expect(storedCorrections(owner)).resolves.toEqual([
      { transaction_id: id, category_id: null, ignored_reason: "returned" },
    ]);
  });

  const takenBack = (id: string) => ({
    transaction_id: id,
    category_id: null,
    ignored_reason: null,
  });

  it("takes both back with no category, and remembers that the user chose it", async () => {
    const { owner, id, category } = await correctable();
    await repository.correct(owner, id, { categoryId: category });

    await expect(repository.correct(owner, id, { categoryId: null })).resolves.toBe(true);
    await expect(repository.correct(owner, id, { categoryId: null })).resolves.toBe(true);

    await expect(storedCorrections(owner)).resolves.toEqual([takenBack(id)]);
    await expect(sourcesOf(owner)).resolves.toEqual([{ source: "user", rule_id: null }]);
  });

  it("records the choice of no category for a transaction that never had one", async () => {
    const { owner, id } = await correctable();

    await expect(repository.correct(owner, id, { categoryId: null })).resolves.toBe(true);

    await expect(storedCorrections(owner)).resolves.toEqual([takenBack(id)]);
    await expect(repository.search(owner, query({ category: "none" }))).resolves.toMatchObject({
      items: [{ id, categoryId: null, ignoredReason: null }],
      counts: { all: 1, review: 1, ignored: 0 },
    });
  });

  it("does not change what was imported, and stays when it is imported again", async () => {
    const { owner, account, id, category } = await correctable();
    const before = await onlyStored(owner);

    await repository.correct(owner, id, { categoryId: category });
    await expect(onlyStored(owner)).resolves.toEqual(before);

    await repository.savePage(owner, account.id, "run-2", [
      received({ pluggyTransactionId: before.pluggy_transaction_id, description: "Renomeada" }),
    ]);
    await expect(storedCorrections(owner)).resolves.toEqual([categorized(id, category)]);
  });

  it("does not correct what is in review, or take back its correction", async () => {
    const { owner, id, category } = await correctable();
    await repository.correct(owner, id, { categoryId: category });
    await change(id, "missing_since", 1000);

    for (const correction of [{ ignoredReason: "other" as const }, { categoryId: null }]) {
      await expect(repository.correct(owner, id, correction)).resolves.toBe(false);
    }
    await expect(storedCorrections(owner)).resolves.toEqual([categorized(id, category)]);
  });

  it("does not correct the transaction of another user, or take back its correction", async () => {
    const { owner, other, id, category } = await correctable();
    await repository.correct(owner, id, { categoryId: category });
    const theirs = await createCategory(other);

    for (const correction of [
      { categoryId: theirs },
      { ignoredReason: "other" as const },
      { categoryId: null },
    ]) {
      await expect(repository.correct(other, id, correction)).resolves.toBe(false);
    }

    await expect(storedCorrections(owner)).resolves.toEqual([categorized(id, category)]);
    await expect(storedCorrections(other)).resolves.toEqual([]);
  });

  it("cannot use the category of another user", async () => {
    const { owner, other, id } = await correctable();
    const theirs = await createCategory(other);

    await expect(repository.correct(owner, id, { categoryId: theirs })).rejects.toThrow(
      NotFoundError,
    );

    await expect(storedCorrections(owner)).resolves.toEqual([]);
  });

  it("says that the category is gone when it was deleted meanwhile", async () => {
    const { owner, id } = await correctable();

    await expect(
      repository.correct(owner, id, { categoryId: crypto.randomUUID() }),
    ).rejects.toThrow(new NotFoundError("Category not found"));

    await expect(storedCorrections(owner)).resolves.toEqual([]);
  });

  it.each([
    ["a category and a reason, by the user", "user", true, "other"],
    ["a category and a reason, by a rule", "rule", true, "other"],
    ["neither, by a rule", "rule", false, null],
  ])("is refused by the database with %s", async (_, source, withCategory, reason) => {
    const { owner, id, category } = await correctable();

    await expect(
      env.DB.prepare(
        `INSERT INTO transaction_correction (transaction_id, user_id, category_id, ignored_reason, source)
         VALUES (?, ?, ?, ?, ?)`,
      )
        .bind(id, owner, withCategory ? category : null, reason, source)
        .run(),
    ).rejects.toThrow("CHECK");
  });

  it("goes away with its transaction", async () => {
    const { owner, id, category } = await correctable();
    await repository.correct(owner, id, { categoryId: category });
    await change(id, "missing_since", 1000);

    await repository.remove(owner, id);

    await expect(storedCorrections(owner)).resolves.toEqual([]);
  });

  it("does not let its category be deleted", async () => {
    const { owner, id, category } = await correctable();
    await repository.correct(owner, id, { categoryId: category });

    await expect(
      env.DB.prepare("DELETE FROM category WHERE id = ?").bind(category).run(),
    ).rejects.toThrow("FOREIGN KEY");
  });

  it("goes away with everything else of a deleted user", async () => {
    const { owner, id, category } = await correctable();
    await repository.correct(owner, id, { categoryId: category });

    await env.DB.prepare("DELETE FROM user WHERE id = ?").bind(owner).run();

    await expect(storedCorrections(owner)).resolves.toEqual([]);
  });
});

const ownName = (description: string) => ({
  description,
  searchText: toSearchText(description),
});

async function namedScenario() {
  const people = await scenario();
  await repository.savePage(people.owner, people.account.id, "run-1", [
    received({ description: "PAG*Exemplo Ficticio" }),
  ]);
  const stored = await onlyStored(people.owner);
  return { ...people, id: stored.id, pluggyTransactionId: stored.pluggy_transaction_id };
}

const namesOf = async (userId: string) =>
  (await storedTransactions(userId)).map(({ own_description }) => own_description);

describe("rename", () => {
  it("keeps the name apart from the bank description, with its search text", async () => {
    const { owner, id } = await namedScenario();
    const before = await onlyStored(owner);

    await expect(repository.rename(owner, id, ownName("Padaria do João"))).resolves.toBe(true);

    await expect(onlyStored(owner)).resolves.toEqual({
      ...before,
      own_description: "Padaria do João",
      own_search_text: "padaria do joao",
      updated_at: expect.any(Number),
    });
    await expect(repository.search(owner, query())).resolves.toMatchObject({
      items: [{ description: "PAG*Exemplo Ficticio", ownDescription: "Padaria do João" }],
    });
  });

  it.each([
    ["nothing", null],
    ["the bank description", ownName("PAG*Exemplo Ficticio")],
  ])("goes back to the bank one with %s", async (_, name) => {
    const { owner, id } = await namedScenario();
    await repository.rename(owner, id, ownName("Padaria"));

    await expect(repository.rename(owner, id, name)).resolves.toBe(true);

    await expect(onlyStored(owner)).resolves.toMatchObject({
      own_description: null,
      own_search_text: null,
    });
  });

  it.each([
    ["spaces", " Loja "],
    ["a tab and a line break", "\tLoja\r\n"],
    ["a no-break space", "Loja\u00a0"],
  ])("compares with the bank description without %s around it", async (_, description) => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [received({ description })]);
    const { id } = await onlyStored(owner);

    await repository.rename(owner, id, ownName("Loja"));

    await expect(namesOf(owner)).resolves.toEqual([null]);
  });

  it("stays when it is imported again, which still updates the bank description", async () => {
    const { owner, account, id, pluggyTransactionId } = await namedScenario();
    await repository.rename(owner, id, ownName("Padaria"));

    await repository.savePage(owner, account.id, "run-2", [
      received({ pluggyTransactionId, description: "Exemplo Renomeado" }),
    ]);

    await expect(onlyStored(owner)).resolves.toMatchObject({
      description: "Exemplo Renomeado",
      search_text: "exemplo renomeado",
      own_description: "Padaria",
      own_search_text: "padaria",
    });
  });

  it.each<[string, RuleResult | undefined, boolean]>([
    ["no correction", undefined, false],
    ["the category of a rule", undefined, true],
    ["a correction by hand", { ignoredReason: "other" }, false],
  ])("leaves %s as it was", async (_, byHand, byRule) => {
    const { owner, id } = await namedScenario();
    if (byRule) {
      await addRule(owner, "exemplo", { categoryId: await createCategory(owner) }, true);
    }
    if (byHand) {
      await repository.correct(owner, id, byHand);
    }
    const before = await correctionRows(owner);

    await repository.rename(owner, id, ownName("Padaria"));
    await repository.rename(owner, id, null);

    await expect(correctionRows(owner)).resolves.toEqual(before);
  });

  it("does not change what is in review, or take back its name", async () => {
    const { owner, id } = await namedScenario();
    await repository.rename(owner, id, ownName("Padaria"));
    await change(id, "missing_since", 1000);

    for (const name of [ownName("Outro nome"), null]) {
      await expect(repository.rename(owner, id, name)).resolves.toBe(false);
    }

    await expect(namesOf(owner)).resolves.toEqual(["Padaria"]);
  });

  it("does not change the transaction of another user, or take back its name", async () => {
    const { owner, other, id } = await namedScenario();
    await repository.rename(owner, id, ownName("Padaria"));
    const before = await onlyStored(owner);

    for (const name of [ownName("Outro nome"), null]) {
      await expect(repository.rename(other, id, name)).resolves.toBe(false);
    }

    await expect(onlyStored(owner)).resolves.toEqual(before);
  });
});

describe("moveToMonth", () => {
  async function savedScenario() {
    const people = await scenario();
    await repository.savePage(people.owner, people.account.id, "run-1", [received()]);
    const { id, pluggy_transaction_id } = await onlyStored(people.owner);
    return { ...people, id, pluggyTransactionId: pluggy_transaction_id };
  }

  it("lists and totals it in the chosen month alone, with the date the bank sent", async () => {
    const { owner, id } = await savedScenario();
    const before = await onlyStored(owner);

    await expect(repository.moveToMonth(owner, id, "2026-04")).resolves.toBe(true);

    await expect(onlyStored(owner)).resolves.toEqual({
      ...before,
      own_month: "2026-04",
      month: "2026-04",
      updated_at: expect.any(Number),
    });
    await expect(repository.search(owner, query({ month: "2026-04" }))).resolves.toMatchObject({
      items: [{ id, date: "2026-03-10", ownMonth: "2026-04" }],
      counts: { all: 1, review: 1, ignored: 0 },
      monthSummary: { spentCents: 1000, expenses: 1 },
    });
    await expect(repository.search(owner, query())).resolves.toMatchObject({
      items: [],
      counts: { all: 0, review: 0, ignored: 0 },
      monthSummary: noSummary,
    });
  });

  it("takes what is ignored to the chosen month too", async () => {
    const { owner, id } = await savedScenario();
    await repository.correct(owner, id, { ignoredReason: "other" });

    await repository.moveToMonth(owner, id, "2027-01");

    await expect(
      repository.search(owner, query({ view: "ignored", month: "2027-01" })),
    ).resolves.toMatchObject({ items: [{ id }], monthSummary: { ignored: 1 } });
  });

  it.each([
    ["nothing", null],
    ["the month of its date", "2026-03"],
  ])("goes back to the month of the date with %s", async (_, month) => {
    const { owner, id } = await savedScenario();
    await repository.moveToMonth(owner, id, "2026-04");

    await expect(repository.moveToMonth(owner, id, month)).resolves.toBe(true);

    await expect(onlyStored(owner)).resolves.toMatchObject({ own_month: null, month: "2026-03" });
  });

  it("keeps the chosen month when the page is read again with another date", async () => {
    const { owner, account, id, pluggyTransactionId } = await savedScenario();
    await repository.moveToMonth(owner, id, "2026-04");

    await repository.savePage(owner, account.id, "run-2", [
      received({ pluggyTransactionId, date: "2026-02-27" }),
    ]);

    await expect(onlyStored(owner)).resolves.toMatchObject({
      date: "2026-02-27",
      own_month: "2026-04",
      month: "2026-04",
    });
  });

  it("does not move what waits for review", async () => {
    const { owner, id } = await reviewScenario();
    const before = await onlyStored(owner);

    for (const month of ["2026-04", null]) {
      await expect(repository.moveToMonth(owner, id, month)).resolves.toBe(false);
    }

    await expect(onlyStored(owner)).resolves.toEqual(before);
  });

  it("does not move the transaction of another user, or take it back", async () => {
    const { owner, other, id } = await savedScenario();
    await repository.moveToMonth(owner, id, "2026-04");
    const before = await onlyStored(owner);

    for (const month of ["2026-05", null]) {
      await expect(repository.moveToMonth(other, id, month)).resolves.toBe(false);
    }

    await expect(onlyStored(owner)).resolves.toEqual(before);
  });
});

describe("search by description", () => {
  it.each([
    ["the bank one", "ficticio"],
    ["the own one", "joao"],
  ])("finds by %s in the list, the counts and the day totals", async (_, text) => {
    const { owner, account, id } = await namedScenario();
    await repository.rename(owner, id, ownName("Padaria do João"));
    await repository.savePage(owner, account.id, "run-1", [received({ description: "Posto" })]);

    await expect(repository.search(owner, query({ searchText: text }))).resolves.toMatchObject({
      items: [{ id }],
      counts: { all: 1, review: 1, ignored: 0 },
    });
  });

  it("finds by the own one what is ignored or in review", async () => {
    const { owner, id } = await namedScenario();
    await repository.rename(owner, id, ownName("Padaria"));
    await repository.correct(owner, id, { ignoredReason: "other" });
    const found = query({ searchText: "padaria" });

    await expect(repository.search(owner, { ...found, view: "ignored" })).resolves.toMatchObject({
      items: [{ id }],
      counts: { all: 0, review: 0, ignored: 1 },
    });

    await change(id, "missing_since", 1000);

    await expect(repository.search(owner, { ...found, view: "review" })).resolves.toMatchObject({
      items: [{ id }],
      counts: { review: 1 },
    });
  });

  it("does not find the name that another user gave", async () => {
    const { owner, other, otherAccount, id } = await namedScenario();
    await repository.rename(owner, id, ownName("Padaria"));
    await repository.savePage(other, otherAccount.id, "run-1", [received()]);

    await expect(repository.search(other, query({ searchText: "padaria" }))).resolves.toMatchObject(
      { items: [], counts: { all: 0 } },
    );
  });
});

describe("search by type", () => {
  async function typedScenario() {
    const people = await scenario();
    const { owner, account } = people;
    const installment = { installmentNumber: 2, installmentTotal: 3 };
    await repository.savePage(owner, account.id, "run-1", [
      received({ description: "Bakery", date: "2026-03-09", amountCents: -100 }),
      received({ description: "Rent", date: "2026-03-08", amountCents: -200 }),
      received({ description: "Fridge", date: "2026-03-07", amountCents: -400, ...installment }),
      received({ description: "Fridge back", date: "2026-03-06", amountCents: 30 }),
      received({ description: "Rent back", date: "2026-03-05", amountCents: 50 }),
      received({
        description: "Numbered back",
        date: "2026-03-04",
        amountCents: 70,
        ...installment,
      }),
      received({ description: "Ignored", date: "2026-03-03", ...installment }),
    ]);
    const stored = await storedTransactions(owner);
    const idOf = (description: string) =>
      stored.find((transaction) => transaction.description === description)?.id ?? "";
    const rent = await createCategory(owner);
    const market = await createCategory(owner);
    for (const description of ["Rent", "Rent back"]) {
      await repository.correct(owner, idOf(description), { categoryId: rent });
    }
    await repository.correct(owner, idOf("Fridge"), { categoryId: market });
    await repository.correct(owner, idOf("Ignored"), { ignoredReason: "other" });
    return { ...people, commitmentIds: [rent], market, idOf };
  }

  it.each<[TransactionType, string[], number]>([
    ["everyday", ["Bakery", "Fridge back"], 2],
    ["commitments", ["Rent", "Fridge", "Rent back", "Numbered back"], 1],
    ["installments", ["Fridge", "Numbered back"], 1],
    ["no_installments", ["Bakery", "Rent", "Fridge back", "Rent back"], 2],
  ])("lists and counts only the %s", async (type, expected, uncategorized) => {
    const { owner, commitmentIds } = await typedScenario();

    const result = await repository.search(owner, query({ typeFilter: { type, commitmentIds } }));

    expect(descriptionsOf(result)).toEqual(expected);
    expect(result.counts).toEqual({
      all: expected.length,
      review: uncategorized,
      ignored: 1,
      missing: 0,
    });
  });

  it("keeps the total of the month whatever the type", async () => {
    const { owner, commitmentIds } = await typedScenario();

    const result = await repository.search(
      owner,
      query({ typeFilter: { type: "everyday", commitmentIds } }),
    );

    expect(result.monthSummary.spentCents).toBe(550);
  });

  it("takes everything for everyday when no category is marked", async () => {
    const { owner } = await typedScenario();

    const result = await repository.search(
      owner,
      query({ typeFilter: { type: "everyday", commitmentIds: [] } }),
    );

    expect(descriptionsOf(result)).toEqual(["Bakery", "Rent", "Fridge back", "Rent back"]);
  });

  it("joins the category", async () => {
    const { owner, commitmentIds, market } = await typedScenario();

    const result = await repository.search(
      owner,
      query({ category: market, typeFilter: { type: "everyday", commitmentIds } }),
    );

    expect(result.items).toEqual([]);
  });

  it("follows the type in what waits for review, and not in the ignored", async () => {
    const { owner, commitmentIds, idOf } = await typedScenario();
    await env.DB.prepare("UPDATE bank_transaction SET missing_since = 1000 WHERE id IN (?, ?)")
      .bind(idOf("Bakery"), idOf("Rent"))
      .run();
    const typeFilter: TypeFilter = { type: "commitments", commitmentIds };

    const review = await repository.search(owner, query({ view: "review", typeFilter }));
    const ignored = await repository.search(
      owner,
      query({ view: "ignored", typeFilter: { type: "everyday", commitmentIds } }),
    );

    expect(descriptionsOf(review)).toEqual(["Rent", "Numbered back"]);
    expect(descriptionsOf(ignored)).toEqual(["Ignored"]);
  });

  it.each(transactionTypes)("does not list %s of another user", async (type) => {
    const { other, commitmentIds } = await typedScenario();

    const result = await repository.search(other, query({ typeFilter: { type, commitmentIds } }));

    expect(result.items).toEqual([]);
  });
});

describe("countByCategory and moveCategory", () => {
  /** Two transactions in one category, one in another and one that does not count. */
  async function usedScenario() {
    const people = await scenario();
    await repository.savePage(
      people.owner,
      people.account.id,
      "run-1",
      Array.from({ length: 4 }, () => received()),
    );
    const [a, b, c, d] = (await storedTransactions(people.owner)).map(({ id }) => id);
    const [market, leisure] = [
      await createCategory(people.owner),
      await createCategory(people.owner),
    ];
    for (const [id, correction] of [
      [a, { categoryId: market }],
      [b, { categoryId: market }],
      [c, { categoryId: leisure }],
      [d, { ignoredReason: "other" }],
    ] as const) {
      await repository.correct(people.owner, id ?? "", correction);
    }
    return { ...people, market, leisure };
  }

  const totals = (rows: { categoryId: string; total: number }[]) =>
    Object.fromEntries(rows.map(({ categoryId, total }) => [categoryId, total]));
  const countsOf = async (userId: string) => totals((await repository.countByCategory(userId))[0]);
  const ruleCountsOf = async (userId: string) =>
    totals((await repository.countByCategory(userId))[1]);

  const rulesOf = async (userId: string) =>
    (await rules.listByUser(userId)).map(({ text, categoryId }) => [text, categoryId]).sort();

  const categoriesOf = async (userId: string) =>
    (await storedCorrections(userId)).map(({ category_id }) => category_id).sort();

  it("counts the transactions of each category", async () => {
    const { owner, market, leisure } = await usedScenario();

    await expect(countsOf(owner)).resolves.toEqual({ [market]: 2, [leisure]: 1 });
  });

  it("moves them to another category", async () => {
    const { owner, market, leisure } = await usedScenario();

    await repository.moveCategory(owner, market, leisure);

    await expect(countsOf(owner)).resolves.toEqual({ [leisure]: 3 });
  });

  it("leaves them without category, keeping the rest", async () => {
    const { owner, market, leisure } = await usedScenario();

    await repository.moveCategory(owner, market, null);

    await expect(categoriesOf(owner)).resolves.toEqual([leisure, null, null, null].sort());
  });

  it("keeps what the user put there as their choice of no category", async () => {
    const { owner, market } = await usedScenario();

    await repository.moveCategory(owner, market, null);
    await addRule(owner, "loja", { ignoredReason: "returned" }, true);

    const corrections = await storedCorrections(owner);
    expect(corrections.map(({ ignored_reason }) => ignored_reason).sort()).toEqual(
      [null, null, null, "other"].sort(),
    );
    await expect(sourcesOf(owner)).resolves.toEqual(
      Array.from({ length: 4 }, () => ({ source: "user", rule_id: null })),
    );
  });

  it("leaves what a rule put there for another rule to take", async () => {
    const { owner, account, market } = await usedScenario();
    await addRule(owner, "mercado", { categoryId: market });
    await repository.savePage(owner, account.id, "run-2", [received({ description: "Mercado" })]);

    await repository.moveCategory(owner, market, null);
    await addRule(owner, "mercado", { ignoredReason: "returned" }, true);

    const corrections = await storedCorrections(owner);
    expect(corrections.filter(({ ignored_reason }) => ignored_reason === "returned")).toHaveLength(
      1,
    );
  });

  it("does not count or move what belongs to another user", async () => {
    const { owner, other, market } = await usedScenario();
    const theirs = await createCategory(other);
    const before = await storedCorrections(owner);

    await expect(countsOf(other)).resolves.toEqual({});
    await repository.moveCategory(other, market, theirs);
    await repository.moveCategory(other, market, null);

    await expect(storedCorrections(owner)).resolves.toEqual(before);
  });

  it("cannot move to the category of another user", async () => {
    const { owner, other, market } = await usedScenario();
    const theirs = await createCategory(other);
    const before = await storedCorrections(owner);

    await expect(repository.moveCategory(owner, market, theirs)).rejects.toThrow(
      DestinationNotFoundError,
    );

    await expect(storedCorrections(owner)).resolves.toEqual(before);
  });

  async function withRules() {
    const people = await usedScenario();
    const { owner, market, leisure } = people;
    await addRule(owner, "mercado um", { categoryId: market });
    await addRule(owner, "mercado dois", { categoryId: market });
    await addRule(owner, "lazer", { categoryId: leisure });
    await addRule(owner, "fatura", { ignoredReason: "card_bill" });
    return people;
  }

  it("counts the rules of each category", async () => {
    const { owner, market, leisure } = await withRules();

    await expect(ruleCountsOf(owner)).resolves.toEqual({ [market]: 2, [leisure]: 1 });
  });

  it("moves the rules with the transactions", async () => {
    const { owner, market, leisure } = await withRules();

    await repository.moveCategory(owner, market, leisure);

    await expect(rulesOf(owner)).resolves.toEqual([
      ["fatura", null],
      ["lazer", leisure],
      ["mercado dois", leisure],
      ["mercado um", leisure],
    ]);
  });

  it("deletes the rules of the category without a destination, keeping what another says", async () => {
    const { owner, account, market, leisure } = await withRules();
    await repository.savePage(owner, account.id, "run-2", [
      received({ description: "Mercado Um" }),
      received({ description: "Lazer" }),
    ]);
    // The edit leaves its transaction in the old category, still pointing at the rule.
    const [first] = await rules
      .listByUser(owner)
      .then((list) => list.filter((r) => r.text === "lazer"));
    await rules.update(
      owner,
      first?.id ?? "",
      { text: "lazer", matchText: "lazer", categoryId: market },
      false,
    );

    await repository.moveCategory(owner, market, null);

    await expect(rulesOf(owner)).resolves.toEqual([["fatura", null]]);
    // The two that the user had put there stay, with no category.
    await expect(categoriesOf(owner)).resolves.toEqual([leisure, leisure, null, null, null].sort());
    await expect(sourcesOf(owner)).resolves.toContainEqual({ source: "rule", rule_id: null });
    await expect(env.DB.prepare("PRAGMA foreign_key_check").all()).resolves.toMatchObject({
      results: [],
    });
  });

  it("does not count, move or delete the rules of another user", async () => {
    const { owner, other, market } = await withRules();
    const theirs = await createCategory(other);
    const before = await rulesOf(owner);

    await expect(ruleCountsOf(other)).resolves.toEqual({});
    await repository.moveCategory(other, market, theirs);
    await repository.moveCategory(other, market, null);

    await expect(rulesOf(owner)).resolves.toEqual(before);
  });

  it("moves nothing when a rule cannot go to the destination", async () => {
    const { owner, other, market } = await withRules();
    const theirs = await createCategory(other);
    const before = await rulesOf(owner);

    await expect(repository.moveCategory(owner, market, theirs)).rejects.toThrow(
      DestinationNotFoundError,
    );

    await expect(rulesOf(owner)).resolves.toEqual(before);
  });

  it("says that the destination is gone when it was deleted meanwhile", async () => {
    const { owner, market } = await usedScenario();
    const before = await storedCorrections(owner);

    await expect(repository.moveCategory(owner, market, crypto.randomUUID())).rejects.toThrow(
      DestinationNotFoundError,
    );

    await expect(storedCorrections(owner)).resolves.toEqual(before);
  });
});

describe("countFirstSeen", () => {
  it("counts what a run added, and not what it saw again", async () => {
    const { owner, account } = await scenario();
    const known = received();
    await repository.savePage(owner, account.id, "run-1", [known]);
    await repository.savePage(owner, account.id, "run-2", [known, received(), received()]);

    await expect(repository.countFirstSeen(owner, "run-1")).resolves.toBe(1);
    await expect(repository.countFirstSeen(owner, "run-2")).resolves.toBe(2);
    await expect(repository.countFirstSeen(owner, "run-3")).resolves.toBe(0);
  });

  it("does not count the transactions of another user", async () => {
    const { owner, other, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [received()]);

    await expect(repository.countFirstSeen(other, "run-1")).resolves.toBe(0);
  });
});

describe("listReplacements and closeRun", () => {
  const period = { runId: "run-2", from: "2026-03-01" };

  async function replacedScenario() {
    const people = await scenario();
    const old = received();
    const renewed = received();
    await repository.savePage(people.owner, people.account.id, "run-1", [old]);
    await repository.savePage(people.owner, people.account.id, "run-2", [renewed]);
    const [kept, duplicate] = await storedTransactions(people.owner);
    if (!kept || !duplicate) {
      throw new Error("Expected two transactions");
    }
    return { ...people, kept, duplicate, renewed };
  }

  it("pairs an equal transaction and keeps the record that already existed", async () => {
    const { owner, account, kept, duplicate, renewed } = await replacedScenario();

    const replacements = await repository.listReplacements(owner, account.id, period);
    await repository.closeRun(owner, account.id, period, replacements);

    expect(replacements).toEqual([
      {
        id: kept.id,
        duplicateId: duplicate.id,
        pluggyTransactionId: renewed.pluggyTransactionId,
        occurredAt: renewed.occurredAt.getTime(),
        lastSeenAt: duplicate.last_seen_at,
      },
    ]);
    await expect(onlyStored(owner)).resolves.toEqual({
      ...kept,
      pluggy_transaction_id: renewed.pluggyTransactionId,
      last_seen_run_id: "run-2",
      last_seen_at: expect.any(Number),
      updated_at: expect.any(Number),
    });
  });

  it.each<[string, Partial<TransactionData>]>([
    ["date", { date: "2026-03-11" }],
    ["amount", { amountCents: -1001 }],
    ["description", { description: "Outra loja" }],
    ["installment", { installmentNumber: 1, installmentTotal: 2 }],
  ])("does not pair transactions with another %s", async (_, difference) => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [received()]);
    await repository.savePage(owner, account.id, "run-2", [received(difference)]);

    await expect(repository.listReplacements(owner, account.id, period)).resolves.toEqual([]);
  });

  it("does not pair transactions of two accounts of the user", async () => {
    const { owner, account } = await scenario();
    const second = await createAccount(owner);
    await repository.savePage(owner, account.id, "run-1", [received()]);
    await repository.savePage(owner, second.id, "run-2", [received()]);

    await expect(repository.listReplacements(owner, second.id, period)).resolves.toEqual([]);
  });

  it("prefers the pair that was seen last", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-0", [received(), received()]);
    const [missing, current] = await storedTransactions(owner);
    await change(missing?.id ?? "", "missing_since", 1000);
    await change(missing?.id ?? "", "last_seen_at", 1000);
    await repository.savePage(owner, account.id, "run-2", [received()]);

    await expect(repository.listReplacements(owner, account.id, period)).resolves.toMatchObject([
      { id: current?.id },
    ]);
  });

  it("pairs an older one when the last one found can not be replaced", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-0", [received()]);
    await repository.savePage(owner, account.id, "run-1", [received()]);
    const [older, last] = await storedTransactions(owner);
    await repository.savePage(owner, account.id, "run-2", [received()]);
    await change(last?.id ?? "", "last_seen_at", Date.now() + 60_000);

    await expect(repository.listReplacements(owner, account.id, period)).resolves.toMatchObject([
      { id: older?.id },
    ]);
  });

  it.each([
    ["moves the one of the duplicate to the record that stays", ["duplicate"], "returned"],
    ["keeps the one of the record that stays", ["kept"], "other"],
    ["prefers the one of the record that stays", ["kept", "duplicate"], "other"],
  ] as const)("%s", async (_, corrected, reason) => {
    const { owner, account, kept, duplicate } = await replacedScenario();
    const corrections = {
      kept: [kept.id, "other"],
      duplicate: [duplicate.id, "returned"],
    } as const;
    for (const record of corrected) {
      const [id, ignoredReason] = corrections[record];
      await repository.correct(owner, id, { ignoredReason });
    }

    const replacements = await repository.listReplacements(owner, account.id, period);
    await repository.closeRun(owner, account.id, period, replacements);

    await expect(storedCorrections(owner)).resolves.toEqual([
      { transaction_id: kept.id, category_id: null, ignored_reason: reason },
    ]);
  });

  it.each([
    ["keeps the name of the record that stays", ["kept"], "Antigo"],
    ["moves the name of the duplicate to the record that stays", ["duplicate"], "Novo"],
    ["prefers the name of the record that stays", ["kept", "duplicate"], "Antigo"],
  ] as const)("%s", async (_, named, expected) => {
    const { owner, account, kept, duplicate } = await replacedScenario();
    const names = { kept: [kept.id, "Antigo"], duplicate: [duplicate.id, "Novo"] } as const;
    for (const record of named) {
      const [id, description] = names[record];
      await repository.rename(owner, id, ownName(description));
    }

    const replacements = await repository.listReplacements(owner, account.id, period);
    await repository.closeRun(owner, account.id, period, replacements);

    await expect(onlyStored(owner)).resolves.toMatchObject({
      id: kept.id,
      own_description: expected,
      own_search_text: toSearchText(expected),
    });
  });

  it.each([
    ["keeps the month of the record that stays", ["kept"], "2026-04"],
    ["moves the month of the duplicate to the record that stays", ["duplicate"], "2026-05"],
    ["prefers the month of the record that stays", ["kept", "duplicate"], "2026-04"],
  ] as const)("%s", async (_, moved, expected) => {
    const { owner, account, kept, duplicate } = await replacedScenario();
    const months = { kept: [kept.id, "2026-04"], duplicate: [duplicate.id, "2026-05"] } as const;
    for (const record of moved) {
      const [id, month] = months[record];
      await repository.moveToMonth(owner, id, month);
    }

    const replacements = await repository.listReplacements(owner, account.id, period);
    await repository.closeRun(owner, account.id, period, replacements);

    await expect(onlyStored(owner)).resolves.toMatchObject({
      id: kept.id,
      own_month: expected,
      month: expected,
      own_description: null,
    });
  });

  it("keeps the name of one record and the month of the other", async () => {
    const { owner, account, kept, duplicate } = await replacedScenario();
    await repository.moveToMonth(owner, kept.id, "2026-04");
    await repository.rename(owner, duplicate.id, ownName("Novo"));

    const replacements = await repository.listReplacements(owner, account.id, period);
    await repository.closeRun(owner, account.id, period, replacements);

    await expect(onlyStored(owner)).resolves.toMatchObject({
      id: kept.id,
      own_description: "Novo",
      own_search_text: "novo",
      own_month: "2026-04",
    });
  });

  it("does not let another user move a month", async () => {
    const { owner, other, account, duplicate } = await replacedScenario();
    await repository.moveToMonth(owner, duplicate.id, "2026-05");
    const replacements = await repository.listReplacements(owner, account.id, period);
    const before = await storedTransactions(owner);

    await repository.closeRun(other, account.id, period, replacements);

    await expect(storedTransactions(owner)).resolves.toEqual(before);
  });

  it("does not let another user move a name", async () => {
    const { owner, other, account, duplicate } = await replacedScenario();
    await repository.rename(owner, duplicate.id, ownName("Novo"));
    const replacements = await repository.listReplacements(owner, account.id, period);
    const before = await storedTransactions(owner);

    await repository.closeRun(other, account.id, period, replacements);

    await expect(storedTransactions(owner)).resolves.toEqual(before);
  });

  /** A record saved in `run-1` and its duplicate in `run-2`, each with what `kept` and `duplicate` say. */
  async function mixedScenario(
    kept: "rule" | "user" | "nothing",
    duplicate: "rule" | "user" | "nothing",
  ) {
    const people = await scenario();
    const { owner, account } = people;
    await repository.savePage(owner, account.id, "run-1", [received()]);
    let rule = "";
    if (kept === "rule") {
      rule = await addRule(owner, "loja", { ignoredReason: "other" }, true);
      await rules.delete(owner, rule);
    }
    if (duplicate === "rule") {
      rule = await addRule(owner, "loja ficticia", { ignoredReason: "returned" });
    }
    await repository.savePage(owner, account.id, "run-2", [received()]);
    const [first, second] = await storedTransactions(owner);
    if (kept === "user") {
      await repository.correct(owner, first?.id ?? "", { ignoredReason: "passed_on" });
    }
    if (duplicate === "user") {
      await repository.correct(owner, second?.id ?? "", { ignoredReason: "own_transfer" });
    }
    return { ...people, keptId: first?.id ?? "" };
  }

  it.each([
    ["rule", "nothing", "other"],
    ["rule", "rule", "other"],
    ["rule", "user", "own_transfer"],
    ["user", "rule", "passed_on"],
    ["user", "user", "passed_on"],
    ["nothing", "user", "own_transfer"],
    ["nothing", "rule", null],
  ] as const)(
    "with %s on the record that stays and %s on the duplicate, ends as %s",
    async (kept, duplicate, reason) => {
      const { owner, account, keptId } = await mixedScenario(kept, duplicate);

      const replacements = await repository.listReplacements(owner, account.id, period);
      await repository.closeRun(owner, account.id, period, replacements);

      await expect(storedCorrections(owner)).resolves.toEqual(
        reason ? [{ transaction_id: keptId, category_id: null, ignored_reason: reason }] : [],
      );
    },
  );

  it("does not let another user drop what a rule said", async () => {
    const { owner, other, account } = await mixedScenario("rule", "user");
    const replacements = await repository.listReplacements(owner, account.id, period);
    const before = await storedCorrections(owner);

    await repository.closeRun(other, account.id, period, replacements);

    await expect(storedCorrections(owner)).resolves.toEqual(before);
  });

  it("leaves nothing behind when the record that would stay is gone", async () => {
    const { owner, account, kept, duplicate } = await replacedScenario();
    await repository.correct(owner, duplicate.id, { ignoredReason: "other" });
    const replacements = await repository.listReplacements(owner, account.id, period);
    await change(kept.id, "missing_since", 1000);
    await repository.remove(owner, kept.id);

    await repository.closeRun(owner, account.id, period, replacements);

    await expect(storedTransactions(owner)).resolves.toEqual([]);
    await expect(storedCorrections(owner)).resolves.toEqual([]);
  });

  it("does not find or change anything of another user", async () => {
    const { owner, other, account, otherAccount, duplicate } = await replacedScenario();
    await repository.savePage(other, otherAccount.id, "run-2", [received()]);
    await repository.correct(owner, duplicate.id, { ignoredReason: "other" });
    const replacements = await repository.listReplacements(owner, account.id, period);
    const before = await storedTransactions(owner);
    const corrections = await storedCorrections(owner);

    await expect(repository.listReplacements(other, account.id, period)).resolves.toEqual([]);
    await expect(repository.listReplacements(other, otherAccount.id, period)).resolves.toEqual([]);
    for (const accountId of [account.id, otherAccount.id]) {
      await repository.closeRun(other, accountId, period, replacements);
    }

    await expect(storedTransactions(owner)).resolves.toEqual(before);
    await expect(storedCorrections(owner)).resolves.toEqual(corrections);
    await expect(storedTransactions(other)).resolves.toHaveLength(1);
  });
});

describe("listInstallments", () => {
  const installment = (changes: Partial<TransactionData> = {}) =>
    received({ installmentNumber: 2, installmentTotal: 10, ...changes });

  const describedIn = async (userId: string, month = "2026-03") =>
    (await repository.listInstallments(userId, month)).map(({ description }) => description).sort();

  it("returns the fields of the list of transactions", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [
      installment({ description: "PARCELA LOJA", amountCents: -8990 }),
    ]);
    const { id } = await onlyStored(owner);
    await repository.rename(owner, id, ownName("Geladeira"));

    await expect(repository.listInstallments(owner, "2026-03")).resolves.toEqual([
      {
        id,
        accountId: account.id,
        date: "2026-03-10",
        description: "PARCELA LOJA",
        ownDescription: "Geladeira",
        ownMonth: null,
        amountCents: -8990,
        installmentNumber: 2,
        installmentTotal: 10,
        missingSince: null,
        categoryId: null,
        ignoredReason: null,
        month: "2026-03",
      },
    ]);
  });

  it("returns the ones of every month of a range, of that user only", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(
      owner,
      account.id,
      "run-1",
      ["2026-03-10", "2026-04-10", "2026-05-10"].map((date) =>
        installment({ date, occurredAt: new Date(`${date}T03:00:00Z`) }),
      ),
    );

    const found = await repository.listInstallments(owner, "2026-03", "2026-04");

    expect(found.map(({ month }) => month).sort()).toEqual(["2026-03", "2026-04"]);
    await expect(
      repository.listInstallments(await createUser(), "2026-03", "2026-05"),
    ).resolves.toEqual([]);
  });

  it("returns each one in the month in which it counts", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [installment({ description: "Movida" })]);
    const { id } = await onlyStored(owner);

    await repository.moveToMonth(owner, id, "2026-04");

    await expect(describedIn(owner)).resolves.toEqual([]);
    await expect(describedIn(owner, "2026-04")).resolves.toEqual(["Movida"]);
  });

  it("returns those of the month, current or future, also across the turn of the year", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(
      owner,
      account.id,
      "run-1",
      ["2026-11-30", "2026-12-01", "2026-12-31", "2027-01-01", "2027-02-01"].map((date) =>
        installment({ date, description: date }),
      ),
    );

    await expect(describedIn(owner, "2026-12")).resolves.toEqual(["2026-12-01", "2026-12-31"]);
    await expect(describedIn(owner, "2027-01")).resolves.toEqual(["2027-01-01"]);
    await expect(describedIn(owner, "2027-03")).resolves.toEqual([]);
  });

  it("leaves out refunds and what is not paid in installments", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [
      installment({ description: "Parcela" }),
      installment({ description: "Estorno", amountCents: 1000 }),
      received({ description: "À vista" }),
    ]);

    await expect(describedIn(owner)).resolves.toEqual(["Parcela"]);
  });

  it("leaves out what is ignored or waits for review, and keeps what was categorized", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [
      installment({ description: "Categorizada" }),
      installment({ description: "Ignorada" }),
      installment({ description: "Em revisão" }),
    ]);
    const stored = await storedTransactions(owner);
    const idOf = (description: string) =>
      stored.find((item) => item.description === description)?.id ?? "";
    await repository.correct(owner, idOf("Categorizada"), {
      categoryId: await createCategory(owner),
    });
    await repository.correct(owner, idOf("Ignorada"), { ignoredReason: "other" });
    await change(idOf("Em revisão"), "missing_since", 1000);

    await expect(describedIn(owner)).resolves.toEqual(["Categorizada"]);
  });

  it("totals each month with the same ones as it lists", async () => {
    const { owner, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [
      installment({ description: "Uma", date: "2026-03-10", amountCents: -100 }),
      installment({ description: "Outra", date: "2026-03-20", amountCents: -200 }),
      installment({ description: "Ignorada", date: "2026-03-21", amountCents: -999 }),
      installment({ description: "Estorno", date: "2026-03-22", amountCents: 999 }),
      received({ description: "À vista", date: "2026-03-23" }),
      installment({ description: "Maio", date: "2026-05-10", amountCents: -400 }),
      installment({ description: "Depois", date: "2026-06-10", amountCents: -800 }),
    ]);
    const ignored = (await storedTransactions(owner)).find(
      ({ description }) => description === "Ignorada",
    );
    await repository.correct(owner, ignored?.id ?? "", { ignoredReason: "other" });

    await expect(repository.totalInstallments(owner, "2026-03", "2026-05")).resolves.toEqual([
      { month: "2026-03", amountCents: 300 },
      { month: "2026-05", amountCents: 400 },
    ]);
  });

  it("never totals the installments of another user", async () => {
    const { owner, other, account } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [installment()]);

    await expect(repository.totalInstallments(other, "2026-01", "2026-12")).resolves.toEqual([]);
  });

  it("never returns the installments of another user", async () => {
    const { owner, other, account, otherAccount } = await scenario();
    await repository.savePage(owner, account.id, "run-1", [installment({ description: "Minha" })]);
    await repository.savePage(other, otherAccount.id, "run-1", [
      installment({ description: "Alheia" }),
    ]);

    await expect(describedIn(owner)).resolves.toEqual(["Minha"]);
    await expect(describedIn(other)).resolves.toEqual(["Alheia"]);
  });
});
