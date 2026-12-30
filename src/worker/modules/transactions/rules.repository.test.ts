import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { NotFoundError } from "@worker/platform/http/app-error";
import { describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createCategory } from "../../../../test/worker/create-category";
import { createUser } from "../../../../test/worker/create-user";
import { storedCorrections, storedTransactions } from "../../../../test/worker/stored-transactions";
import { type RuleData, type RuleResult, RulesRepository } from "./rules.repository";
import { toMatchText, toSearchText } from "./search-text";
import { type TransactionData, TransactionsRepository } from "./transactions.repository";

const database = createDatabase(env.DB);
const repository = new RulesRepository(database);
const transactions = new TransactionsRepository(database);

function received(description: string, changes: Partial<TransactionData> = {}): TransactionData {
  const date = changes.date ?? "2026-03-10";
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

async function scenario() {
  const [owner, other] = [await createUser(), await createUser()];
  const [account, otherAccount] = [await createAccount(owner), await createAccount(other)];
  const category = await createCategory(owner);

  const save = async (userId: string, ...rows: TransactionData[]) => {
    const { id } = userId === owner ? account : otherAccount;
    await transactions.savePage(userId, id, "run-1", rows);
  };
  const idOf = async (userId: string, description: string) =>
    (await storedTransactions(userId)).find((row) => row.description === description)?.id ?? "";

  return { owner, other, account, category, save, idOf };
}

function rule(text: string, result: RuleResult = { ignoredReason: "other" }): RuleData {
  return { text, matchText: toMatchText(text), ...result };
}

async function add(userId: string, data: RuleData, apply = false) {
  const id = crypto.randomUUID();
  await expect(repository.create(userId, id, data, apply)).resolves.toBe(true);
  return id;
}

function age(ruleId: string, createdAt: number) {
  return env.DB.prepare("UPDATE transaction_rule SET created_at = ? WHERE id = ?")
    .bind(createdAt, ruleId)
    .run();
}

/** The descriptions that each rule gave its result to, or `user` for what was corrected by hand. */
async function resultsOf(userId: string) {
  const { results } = await env.DB.prepare(
    `SELECT t.description, c.source, c.rule_id, c.category_id, c.ignored_reason
     FROM transaction_correction AS c JOIN bank_transaction AS t ON t.id = c.transaction_id
     WHERE c.user_id = ? ORDER BY t.description`,
  )
    .bind(userId)
    .all<{
      description: string;
      source: string;
      rule_id: string | null;
      category_id: string | null;
      ignored_reason: string | null;
    }>();
  return results;
}

const descriptionsOfRule = async (userId: string, ruleId: string) =>
  (await resultsOf(userId)).filter((row) => row.rule_id === ruleId).map((row) => row.description);

describe("which transactions a rule takes", () => {
  it.each([
    [
      "the words in sequence",
      "POSTO EXEMPLO",
      ["Posto Exemplo PARC 03/10", "COMPRA *Posto-Exemplo"],
      ["Imposto Exemplo", "Posto do Exemplo", "Exemplo Posto"],
    ],
    ["whole words only", "POSTO", ["Posto 12"], ["IMPOSTO", "Postos"]],
    [
      "whatever the case and accents",
      "farmácia fictícia",
      ["FARMACIA FICTICIA", "Farmácia Fictícia"],
      ["Farmacia"],
    ],
    ["whatever the punctuation", "loja.exemplo", ["LOJA - EXEMPLO", "Loja_Exemplo 2"], ["Loja"]],
  ])("takes %s", async (_, text, taken, left) => {
    const { owner, save } = await scenario();
    await save(owner, ...[...taken, ...left].map((description) => received(description)));

    const id = await add(owner, rule(text), true);

    await expect(descriptionsOfRule(owner, id)).resolves.toEqual([...taken].sort());
  });

  it("prefers the longest text, whatever the order of creation", async () => {
    const { owner, save } = await scenario();
    await save(owner, received("Posto Exemplo Centro"));
    const short = await add(owner, rule("posto"));
    const long = await add(owner, rule("posto exemplo"));
    await age(short, 1000);
    await age(long, 2000);

    await repository.update(owner, short, rule("posto"), true);
    await expect(descriptionsOfRule(owner, short)).resolves.toEqual([]);

    await repository.update(owner, long, rule("posto exemplo"), true);
    await expect(descriptionsOfRule(owner, long)).resolves.toEqual(["Posto Exemplo Centro"]);
  });

  it("prefers the oldest on a tie of length", async () => {
    const { owner, save } = await scenario();
    await save(owner, received("Loja Casa"));
    const younger = await add(owner, rule("loja"));
    const older = await add(owner, rule("casa"));
    await age(younger, 2000);
    await age(older, 1000);

    await repository.update(owner, younger, rule("loja"), true);
    await expect(descriptionsOfRule(owner, younger)).resolves.toEqual([]);

    await repository.update(owner, older, rule("casa"), true);
    await expect(descriptionsOfRule(owner, older)).resolves.toEqual(["Loja Casa"]);
  });
});

describe("a transaction with a name of its own", () => {
  async function renamed() {
    const people = await scenario();
    const { owner, save, idOf } = people;
    await save(owner, received("PAG Exemplo"), received("Posto Modelo"));
    const [toStore, fromStation] = [
      await idOf(owner, "PAG Exemplo"),
      await idOf(owner, "Posto Modelo"),
    ];
    await transactions.rename(owner, toStore, { description: "Posto", searchText: "posto" });
    await transactions.rename(owner, fromStation, { description: "Loja", searchText: "loja" });
    return { ...people, toStore, fromStation };
  }

  it("is matched by the words of the bank description, not by those of the name", async () => {
    const { owner, toStore, fromStation } = await renamed();

    const id = await add(owner, rule("posto"), true);

    await expect(descriptionsOfRule(owner, id)).resolves.toEqual(["Posto Modelo"]);
    await expect(repository.preview(owner, "posto")).resolves.toMatchObject({
      found: 1,
      latest: [{ id: fromStation }],
    });
    await expect(repository.takesTransaction(owner, toStore, "posto")).resolves.toBe(false);
    await expect(repository.takesTransaction(owner, fromStation, "posto")).resolves.toBe(true);
  });

  it("cannot have a rule made from it with the words of the name", async () => {
    const { owner, toStore } = await renamed();

    await expect(
      repository.create(owner, crypto.randomUUID(), rule("posto"), false, toStore),
    ).resolves.toBe(false);

    await expect(repository.listByUser(owner)).resolves.toEqual([]);
  });
});

describe("create", () => {
  it("saves it without changing what is already imported", async () => {
    const { owner, category, save } = await scenario();
    await save(owner, received("Loja Exemplo"));

    await add(owner, rule("loja exemplo", { categoryId: category }));

    await expect(resultsOf(owner)).resolves.toEqual([]);
    await expect(repository.listByUser(owner)).resolves.toEqual([
      {
        id: expect.any(String),
        text: "loja exemplo",
        categoryId: category,
        ignoredReason: null,
        transactionCount: 0,
      },
    ]);
  });

  it("applies the result to what has none, or one of a rule", async () => {
    const { owner, category, save, idOf } = await scenario();
    await save(
      owner,
      received("Loja Exemplo A"),
      received("Loja Exemplo B"),
      received("Loja Exemplo C"),
      received("Outra"),
    );
    const first = await add(owner, rule("loja"), true);
    await transactions.correct(owner, await idOf(owner, "Loja Exemplo B"), {
      ignoredReason: "returned",
    });
    await transactions.correct(owner, await idOf(owner, "Loja Exemplo C"), { categoryId: null });

    const second = await add(owner, rule("loja exemplo", { categoryId: category }), true);

    await expect(resultsOf(owner)).resolves.toEqual([
      {
        description: "Loja Exemplo A",
        source: "rule",
        rule_id: second,
        category_id: category,
        ignored_reason: null,
      },
      {
        description: "Loja Exemplo B",
        source: "user",
        rule_id: null,
        category_id: null,
        ignored_reason: "returned",
      },
      {
        description: "Loja Exemplo C",
        source: "user",
        rule_id: null,
        category_id: null,
        ignored_reason: null,
      },
    ]);
    await expect(descriptionsOfRule(owner, first)).resolves.toEqual([]);
  });

  it("leaves what waits for review as it is", async () => {
    const { owner, save, idOf } = await scenario();
    await save(owner, received("Loja Sumida"), received("Loja Presente"));
    await env.DB.prepare("UPDATE bank_transaction SET missing_since = 1 WHERE id = ?")
      .bind(await idOf(owner, "Loja Sumida"))
      .run();

    await expect(repository.preview(owner, "loja")).resolves.toMatchObject({
      found: 2,
      changes: 1,
    });
    await add(owner, rule("loja"), true);

    await expect(resultsOf(owner)).resolves.toEqual([
      expect.objectContaining({ description: "Loja Presente" }),
    ]);
  });

  it("does not take from a longer rule what it would take", async () => {
    const { owner, save } = await scenario();
    await save(owner, received("Loja Exemplo"), received("Loja"));
    const long = await add(owner, rule("loja exemplo"), true);

    const short = await add(owner, rule("loja"), true);

    await expect(descriptionsOfRule(owner, long)).resolves.toEqual(["Loja Exemplo"]);
    await expect(descriptionsOfRule(owner, short)).resolves.toEqual(["Loja"]);
  });

  it("refuses the words of another rule, and applies nothing", async () => {
    const { owner, save } = await scenario();
    await save(owner, received("Loja Exemplo"));
    await add(owner, rule("Loja Exemplo"));

    for (const apply of [true, false]) {
      await expect(
        repository.create(owner, crypto.randomUUID(), rule("loja-exemplo!"), apply),
      ).resolves.toBe(false);
    }

    await expect(repository.listByUser(owner)).resolves.toHaveLength(1);
    await expect(resultsOf(owner)).resolves.toEqual([]);
  });

  it("lets each user have a rule with the same words, without reaching the other", async () => {
    const { owner, other, save } = await scenario();
    await save(owner, received("Loja Exemplo"));
    await save(other, received("Loja Exemplo"));
    await add(owner, rule("loja exemplo"));

    const theirs = await add(other, rule("loja exemplo"), true);

    await expect(descriptionsOfRule(other, theirs)).resolves.toEqual(["Loja Exemplo"]);
    await expect(resultsOf(owner)).resolves.toEqual([]);
    await expect(repository.listByUser(owner)).resolves.toMatchObject([{ transactionCount: 0 }]);
  });

  it.each([true, false])("cannot use the category of another user (apply %s)", async (apply) => {
    const { owner, other } = await scenario();
    const theirs = await createCategory(other);

    await expect(
      repository.create(owner, crypto.randomUUID(), rule("loja", { categoryId: theirs }), apply),
    ).rejects.toThrow(new NotFoundError("Category not found"));

    await expect(repository.listByUser(owner)).resolves.toEqual([]);
  });
});

describe("create from a transaction", () => {
  const create = (userId: string, data: RuleData, transactionId: string, apply = false) =>
    repository.create(userId, crypto.randomUUID(), data, apply, transactionId);

  async function twoStores() {
    const people = await scenario();
    await people.save(people.owner, received("Loja Exemplo Centro"), received("Loja Exemplo Sul"));
    const centre = await people.idOf(people.owner, "Loja Exemplo Centro");
    return { ...people, centre };
  }

  it("saves the rule and gives its result to that transaction, which it then counts", async () => {
    const { owner, centre, category } = await twoStores();
    const id = crypto.randomUUID();

    await expect(
      repository.create(owner, id, rule("loja", { categoryId: category }), false, centre),
    ).resolves.toBe(true);

    await expect(resultsOf(owner)).resolves.toEqual([
      {
        description: "Loja Exemplo Centro",
        source: "rule",
        rule_id: id,
        category_id: category,
        ignored_reason: null,
      },
    ]);
    await expect(repository.listByUser(owner)).resolves.toMatchObject([{ transactionCount: 1 }]);
  });

  it("replaces a correction by hand, whatever the rules of another user are", async () => {
    const { owner, other, centre, category } = await twoStores();
    await transactions.correct(owner, centre, { categoryId: category });
    await add(other, rule("loja exemplo centro"));
    const id = crypto.randomUUID();

    await repository.create(owner, id, rule("loja"), false, centre);

    await expect(resultsOf(owner)).resolves.toEqual([
      expect.objectContaining({ source: "rule", rule_id: id, category_id: null }),
    ]);
  });

  it("keeps it as chosen by hand against a longer rule, so that applying that one does not undo it", async () => {
    const { owner, centre, category } = await twoStores();
    const longer = await add(owner, rule("loja exemplo centro", { categoryId: category }), true);
    const id = crypto.randomUUID();
    const chosen = {
      description: "Loja Exemplo Centro",
      source: "user",
      rule_id: null,
      category_id: null,
      ignored_reason: "other",
    };

    await repository.create(owner, id, rule("loja"), false, centre);
    await expect(resultsOf(owner)).resolves.toEqual([chosen]);

    await repository.update(
      owner,
      longer,
      rule("loja exemplo centro", { categoryId: category }),
      true,
    );
    await expect(resultsOf(owner)).resolves.toEqual([chosen]);
  });

  it("lets a later bulk apply reach it", async () => {
    const { owner, centre, category } = await twoStores();
    await transactions.correct(owner, centre, { categoryId: null });
    const id = crypto.randomUUID();
    await repository.create(owner, id, rule("loja"), false, centre);

    await repository.update(owner, id, rule("loja", { categoryId: category }), true);

    await expect(resultsOf(owner)).resolves.toEqual([
      expect.objectContaining({ description: "Loja Exemplo Centro", category_id: category }),
      expect.objectContaining({ description: "Loja Exemplo Sul", category_id: category }),
    ]);
  });

  it("applies to the others with the same protections as always", async () => {
    const { owner, save, idOf, category } = await twoStores();
    await save(owner, received("Loja Exemplo Norte"), received("Loja Sumida"));
    await transactions.correct(owner, await idOf(owner, "Loja Exemplo Sul"), { categoryId: null });
    await env.DB.prepare("UPDATE bank_transaction SET missing_since = 1 WHERE id = ?")
      .bind(await idOf(owner, "Loja Sumida"))
      .run();
    const centre = await idOf(owner, "Loja Exemplo Centro");

    await create(owner, rule("loja", { categoryId: category }), centre, true);

    await expect(resultsOf(owner)).resolves.toMatchObject([
      { description: "Loja Exemplo Centro", source: "rule", category_id: category },
      { description: "Loja Exemplo Norte", source: "rule", category_id: category },
      { description: "Loja Exemplo Sul", source: "user", category_id: null },
    ]);
  });

  async function refused(userId: string, transactionId: string, text: string, apply: boolean) {
    const rules = await repository.listByUser(userId);
    const results = await resultsOf(userId);

    await expect(create(userId, rule(text), transactionId, apply)).resolves.toBe(false);

    await expect(repository.listByUser(userId)).resolves.toEqual(rules);
    await expect(resultsOf(userId)).resolves.toEqual(results);
  }

  it.each([true, false])("saves nothing when it cannot (apply %s)", async (apply) => {
    const { owner, centre, category } = await twoStores();
    await transactions.correct(owner, centre, { categoryId: category });

    // Not its words, and words that the transaction only has a part of.
    await refused(owner, centre, "sul", apply);
    await refused(owner, centre, "loj", apply);
    await refused(owner, crypto.randomUUID(), "loja", apply);

    await add(owner, rule("loja"));
    await refused(owner, centre, "Loja!", apply);

    await env.DB.prepare("UPDATE bank_transaction SET missing_since = 1 WHERE id = ?")
      .bind(centre)
      .run();
    await refused(owner, centre, "exemplo", apply);
  });

  it("does not take or change the transaction of another user", async () => {
    const { owner, other, centre, save } = await twoStores();
    await save(other, received("Loja Exemplo Centro"));

    await refused(other, centre, "loja", true);

    await expect(resultsOf(owner)).resolves.toEqual([]);
  });

  it("tells whether the words are in a transaction that can be corrected", async () => {
    const { owner, other, centre } = await twoStores();

    await expect(repository.takesTransaction(owner, centre, "exemplo centro")).resolves.toBe(true);
    await expect(repository.takesTransaction(owner, centre, "sul")).resolves.toBe(false);
    await expect(repository.takesTransaction(other, centre, "loja")).resolves.toBeUndefined();

    await env.DB.prepare("UPDATE bank_transaction SET missing_since = 1 WHERE id = ?")
      .bind(centre)
      .run();
    await expect(repository.takesTransaction(owner, centre, "loja")).resolves.toBeUndefined();
  });
});

describe("update", () => {
  async function applied() {
    const people = await scenario();
    await people.save(people.owner, received("Loja Exemplo"), received("Mercado Exemplo"));
    const id = await add(people.owner, rule("loja", { categoryId: people.category }), true);
    return { ...people, id };
  }

  it("changes the rule without changing what it categorized", async () => {
    const { owner, id, category } = await applied();
    const before = await resultsOf(owner);

    await expect(repository.update(owner, id, rule("mercado"), false)).resolves.toBe(true);

    await expect(resultsOf(owner)).resolves.toEqual(before);
    await expect(repository.listByUser(owner)).resolves.toEqual([
      { id, text: "mercado", categoryId: null, ignoredReason: "other", transactionCount: 1 },
    ]);
    expect(before).toMatchObject([{ description: "Loja Exemplo", category_id: category }]);
  });

  it("changes only what matches the new words when applied", async () => {
    const { owner, id, category } = await applied();

    await expect(repository.update(owner, id, rule("mercado"), true)).resolves.toBe(true);

    await expect(resultsOf(owner)).resolves.toMatchObject([
      { description: "Loja Exemplo", rule_id: id, category_id: category, ignored_reason: null },
      { description: "Mercado Exemplo", rule_id: id, category_id: null, ignored_reason: "other" },
    ]);
  });

  it("gives the new result to what already had the old one", async () => {
    const { owner, id } = await applied();

    await repository.update(owner, id, rule("loja"), true);

    await expect(resultsOf(owner)).resolves.toMatchObject([
      { description: "Loja Exemplo", category_id: null, ignored_reason: "other" },
    ]);
  });

  it("refuses the words of another rule, and applies nothing", async () => {
    const { owner, id } = await applied();
    await add(owner, rule("mercado"));
    const before = await resultsOf(owner);

    for (const apply of [true, false]) {
      await expect(repository.update(owner, id, rule("Mercado"), apply)).resolves.toBe(false);
    }

    await expect(resultsOf(owner)).resolves.toEqual(before);
  });

  it("does not change or apply the rule of another user", async () => {
    const { owner, other, id, save } = await applied();
    await save(other, received("Mercado Exemplo"));
    const before = [await repository.listByUser(owner), await resultsOf(owner)];

    for (const apply of [true, false]) {
      await expect(repository.update(other, id, rule("mercado"), apply)).resolves.toBe(false);
    }

    await expect(Promise.all([repository.listByUser(owner), resultsOf(owner)])).resolves.toEqual(
      before,
    );
    await expect(resultsOf(other)).resolves.toEqual([]);
  });

  it("cannot use the category of another user", async () => {
    const { owner, other, id } = await applied();
    const theirs = await createCategory(other);

    await expect(
      repository.update(owner, id, rule("loja", { categoryId: theirs }), true),
    ).rejects.toThrow(NotFoundError);

    await expect(repository.listByUser(owner)).resolves.toMatchObject([{ text: "loja" }]);
  });
});

describe("delete", () => {
  it("leaves what it categorized as it is, and without the ID of the rule", async () => {
    const { owner, category, save } = await scenario();
    await save(owner, received("Loja Exemplo"));
    const id = await add(owner, rule("loja", { categoryId: category }), true);

    await expect(repository.delete(owner, id)).resolves.toBe(true);

    await expect(repository.listByUser(owner)).resolves.toEqual([]);
    await expect(resultsOf(owner)).resolves.toEqual([
      {
        description: "Loja Exemplo",
        source: "rule",
        rule_id: null,
        category_id: category,
        ignored_reason: null,
      },
    ]);
  });

  it("does not delete the rule of another user, or touch what it categorized", async () => {
    const { owner, other, save } = await scenario();
    await save(owner, received("Loja Exemplo"));
    const id = await add(owner, rule("loja"), true);
    const before = await resultsOf(owner);

    await expect(repository.delete(other, id)).resolves.toBe(false);

    await expect(repository.listByUser(owner)).resolves.toHaveLength(1);
    await expect(resultsOf(owner)).resolves.toEqual(before);
  });
});

describe("listByUser and exists", () => {
  it("counts what each rule categorized, and not the corrections made by hand", async () => {
    const { owner, save, idOf } = await scenario();
    await save(owner, received("Loja A"), received("Loja B"), received("Mercado"));
    await add(owner, rule("loja"), true);
    await add(owner, rule("mercado"), true);
    await transactions.correct(owner, await idOf(owner, "Loja B"), { ignoredReason: "other" });

    const rules = await repository.listByUser(owner);

    expect(
      Object.fromEntries(rules.map(({ text, transactionCount }) => [text, transactionCount])),
    ).toEqual({ loja: 1, mercado: 1 });
  });

  it("tells nothing about the rules of another user", async () => {
    const { owner, other } = await scenario();
    const id = await add(owner, rule("loja"));

    await expect(repository.listByUser(other)).resolves.toEqual([]);
    await expect(repository.exists(other, id)).resolves.toBe(false);
    await expect(repository.exists(owner, id)).resolves.toBe(true);
  });
});

describe("matching", () => {
  it("gives the rules that have words of the transaction, in the order in which they win", async () => {
    const { owner, save, idOf } = await scenario();
    await save(owner, received("Compra Posto Exemplo Centro"));
    const short = await add(owner, rule("posto"));
    const oldest = await add(owner, rule("exemplo centro"));
    const long = await add(owner, rule("posto exemplo centro"));
    const newest = await add(owner, rule("compra posto"));
    await add(owner, rule("mercado"));
    await age(oldest, 1);
    await age(newest, 2);

    await expect(
      repository.matching(owner, await idOf(owner, "Compra Posto Exemplo Centro")),
    ).resolves.toEqual({
      ruleIds: [long, oldest, newest, short],
      categoryId: null,
      ignoredReason: null,
    });
  });

  it("goes by the words of the bank, even after a correction by hand or a new name", async () => {
    const { owner, category, save, idOf } = await scenario();
    await save(owner, received("Loja Exemplo"));
    const ruleId = await add(owner, rule("loja"), true);
    await add(owner, rule("presente"));
    const transactionId = await idOf(owner, "Loja Exemplo");
    await transactions.rename(owner, transactionId, {
      description: "Presente",
      searchText: "presente",
    });
    await transactions.correct(owner, transactionId, { categoryId: category });

    await expect(repository.matching(owner, transactionId)).resolves.toEqual({
      ruleIds: [ruleId],
      categoryId: category,
      ignoredReason: null,
    });
  });

  it("tells what the transaction has, also when no rule takes it", async () => {
    const { owner, save, idOf } = await scenario();
    await save(owner, received("Loja Exemplo"));
    const transactionId = await idOf(owner, "Loja Exemplo");
    await transactions.correct(owner, transactionId, { ignoredReason: "returned" });

    await expect(repository.matching(owner, transactionId)).resolves.toEqual({
      ruleIds: [],
      categoryId: null,
      ignoredReason: "returned",
    });
  });

  it("tells nothing of the transaction or of the rules of another user", async () => {
    const { owner, other, save, idOf } = await scenario();
    await save(owner, received("Loja Exemplo"));
    await save(other, received("Loja Exemplo"));
    const ruleId = await add(owner, rule("loja"), true);
    await add(other, rule("loja exemplo"), true);
    const transactionId = await idOf(owner, "Loja Exemplo");

    await expect(repository.matching(other, transactionId)).resolves.toBeUndefined();
    await expect(repository.matching(owner, transactionId)).resolves.toEqual({
      ruleIds: [ruleId],
      categoryId: null,
      ignoredReason: "other",
    });
  });
});

describe("preview", () => {
  async function imported() {
    const people = await scenario();
    await people.save(
      people.owner,
      received("Loja Exemplo 1", { date: "2026-01-05", amountCents: -100 }),
      received("Loja Exemplo 2", { date: "2026-02-05", amountCents: -200 }),
      received("Loja Exemplo 3", { date: "2026-03-05", amountCents: -300 }),
      received("Loja Exemplo 4", { date: "2026-03-06", amountCents: -400 }),
      received("Mercado", { date: "2026-03-07" }),
    );
    return people;
  }

  it("counts what has the words, and tells the three most recent", async () => {
    const { owner } = await imported();

    await expect(repository.preview(owner, "loja exemplo")).resolves.toEqual({
      found: 4,
      changes: 4,
      latest: [
        { id: expect.any(String), date: "2026-03-06", amountCents: -400 },
        { id: expect.any(String), date: "2026-03-05", amountCents: -300 },
        { id: expect.any(String), date: "2026-02-05", amountCents: -200 },
      ],
    });
  });

  it("does not count as changes what was corrected by hand or has a better rule", async () => {
    const { owner, idOf } = await imported();
    await transactions.correct(owner, await idOf(owner, "Loja Exemplo 1"), { categoryId: null });
    await add(owner, rule("exemplo 2"), true);
    await add(owner, rule("loja exemplo 3"), true);

    await expect(repository.preview(owner, "loja exemplo")).resolves.toMatchObject({
      found: 4,
      changes: 2,
    });
  });

  it("counts as changes what another rule of a shorter text categorized", async () => {
    const { owner } = await imported();
    await add(owner, rule("loja"), true);

    await expect(repository.preview(owner, "loja exemplo")).resolves.toMatchObject({ changes: 4 });
  });

  it("loses a tie against an older rule when new, and wins it when it is that rule", async () => {
    const { owner } = await imported();
    const older = await add(owner, rule("exemplo"), true);

    await expect(repository.preview(owner, "exemplo")).resolves.toMatchObject({ changes: 0 });
    await expect(repository.preview(owner, "exemplo", older)).resolves.toMatchObject({
      changes: 4,
    });
  });

  it("leaves out the rule being edited, whose old words no longer count", async () => {
    const { owner } = await imported();
    const id = await add(owner, rule("loja exemplo"), true);

    await expect(repository.preview(owner, "loja", id)).resolves.toMatchObject({
      found: 4,
      changes: 4,
    });
  });

  it("sends no recent transactions when one is asked about, as the panel shows none", async () => {
    const { owner, idOf } = await imported();
    const asked = await idOf(owner, "Loja Exemplo 1");

    await expect(repository.preview(owner, "loja", undefined, asked)).resolves.toMatchObject({
      latest: [],
    });
  });

  it("leaves the transaction asked about out of what applying would change", async () => {
    const { owner, idOf } = await imported();
    const asked = await idOf(owner, "Loja Exemplo 1");

    await expect(repository.preview(owner, "loja", undefined, asked)).resolves.toMatchObject({
      found: 4,
      changes: 3,
    });
    await expect(repository.preview(owner, "mercado", undefined, asked)).resolves.toMatchObject({
      found: 1,
      changes: 1,
    });
  });

  it("finds nothing of another user, even with the ID of their rule", async () => {
    const { owner, other, save, idOf } = await imported();
    const id = await add(owner, rule("loja"), true);
    await save(other, received("Mercado"));

    const nothing = { found: 0, changes: 0, latest: [] };
    await expect(repository.preview(other, "loja exemplo")).resolves.toEqual(nothing);
    await expect(repository.preview(other, "loja", id)).resolves.toEqual(nothing);
    const theirs = await idOf(owner, "Loja Exemplo 1");
    await expect(repository.preview(other, "loja", undefined, theirs)).resolves.toEqual(nothing);
  });
});

describe("the database", () => {
  const insertRule = (userId: string, categoryId: string | null, reason: string | null) =>
    env.DB.prepare(
      `INSERT INTO transaction_rule (id, user_id, text, match_text, category_id, ignored_reason)
       VALUES (?, ?, 'loja', 'loja', ?, ?)`,
    )
      .bind(crypto.randomUUID(), userId, categoryId, reason)
      .run();

  it("refuses a rule with a category and a reason, or with neither", async () => {
    const { owner, category } = await scenario();

    await expect(insertRule(owner, category, "other")).rejects.toThrow("CHECK");
    await expect(insertRule(owner, null, null)).rejects.toThrow("CHECK");
  });

  it("does not let the category of a rule be deleted", async () => {
    const { owner, category } = await scenario();
    await add(owner, rule("loja", { categoryId: category }));

    await expect(
      env.DB.prepare("DELETE FROM category WHERE id = ?").bind(category).run(),
    ).rejects.toThrow("FOREIGN KEY");
  });

  it("does not let a correction point at the rule of another user", async () => {
    const { owner, other, save, idOf } = await scenario();
    await save(owner, received("Loja"));
    const theirs = await add(other, rule("loja"));

    await expect(
      env.DB.prepare(
        `INSERT INTO transaction_correction (transaction_id, user_id, ignored_reason, source, rule_id)
         VALUES (?, ?, 'other', 'rule', ?)`,
      )
        .bind(await idOf(owner, "Loja"), owner, theirs)
        .run(),
    ).rejects.toThrow("FOREIGN KEY");
  });

  it("removes everything of a deleted user, rules and what they categorized", async () => {
    const { owner, category, save } = await scenario();
    await save(owner, received("Loja"));
    await add(owner, rule("loja", { categoryId: category }), true);

    await env.DB.prepare("DELETE FROM user WHERE id = ?").bind(owner).run();

    await expect(repository.listByUser(owner)).resolves.toEqual([]);
    await expect(storedCorrections(owner)).resolves.toEqual([]);
  });
});
