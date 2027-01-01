import { env } from "cloudflare:workers";
import { PluggyClient } from "@worker/modules/pluggy/pluggy.client";
import { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import { createDatabase } from "@worker/platform/database/database";
import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createUser } from "../../../../test/worker/create-user";
import { type FakeTransaction, fakePluggy } from "../../../../test/worker/fake-pluggy";
import { storedCorrections, storedTransactions } from "../../../../test/worker/stored-transactions";
import { ImportStartRepository } from "./import-start.repository";
import { RulesRepository } from "./rules.repository";
import { type ImportAccount, TransactionImportService } from "./transaction-import.service";
import { TransactionsRepository } from "./transactions.repository";

const repository = new TransactionsRepository(createDatabase(env.DB));
const rules = new RulesRepository(createDatabase(env.DB));
const from = "2026-01-01";

let owner: string;
let account: ImportAccount;
let pluggy: ReturnType<typeof fakePluggy>;
let service: TransactionImportService;

beforeEach(async () => {
  owner = await createUser();
  account = await createAccount(owner);
  pluggy = fakePluggy();
  service = new TransactionImportService(
    repository,
    new PluggyService({
      userId: owner,
      client: new PluggyClient({
        clientId: "fake-client-id",
        clientSecret: "fake-client-secret",
        fetch: pluggy.fetch,
        retryPauseMs: 0,
      }),
    }),
  );
});

function bankSends(...transactions: FakeTransaction[]) {
  pluggy.transactions[account.pluggyAccountId] = transactions;
}

const on = (day: string, id: string, changes: Partial<FakeTransaction> = {}): FakeTransaction => ({
  id,
  date: `${day}T03:00:00.000Z`,
  ...changes,
});

async function readPages(runId: string, start = from) {
  let after: string | null = null;
  do {
    after = await service.importPage(owner, account, { runId, from: start, after });
  } while (after);
}

async function run(runId: string, start = from) {
  await readPages(runId, start);
  await service.finish(owner, account, { runId, from: start });
}

async function review() {
  const stored = await storedTransactions(owner);
  return Object.fromEntries(
    stored.map((transaction) => [
      transaction.pluggy_transaction_id,
      transaction.missing_since !== null,
    ]),
  );
}

// Reading the same thing again only changes when it was read.
async function snapshot() {
  const stored = await storedTransactions(owner);
  return stored.map((transaction) => ({
    ...transaction,
    updated_at: undefined,
    last_seen_at: undefined,
  }));
}

describe("importPage", () => {
  it("saves one page and tells where the next one starts", async () => {
    bankSends(on("2026-03-01", "a"), on("2026-03-02", "b"), on("2026-03-03", "c"));
    pluggy.pageSize = 2;

    const next = await service.importPage(owner, account, { runId: "run-1", from, after: null });
    expect(next).toBe("start==2");
    await expect(review()).resolves.toEqual({ a: false, b: false });

    const end = await service.importPage(owner, account, { runId: "run-1", from, after: next });
    expect(end).toBeNull();
    await expect(review()).resolves.toEqual({ a: false, b: false, c: false });
  });

  it("asks for the account of Pluggy from the start of the period", async () => {
    await service.importPage(owner, account, { runId: "run-1", from: "2026-02-03", after: null });

    expect(pluggy.fetch).toHaveBeenLastCalledWith(
      `https://api.pluggy.ai/v2/transactions?accountId=${account.pluggyAccountId}&dateFrom=2026-02-03`,
      expect.anything(),
    );
  });

  it("applies the rules of the type of the account", async () => {
    const transactions = [on("2026-03-01", "out"), on("2026-03-02", "in", { type: "CREDIT" })];
    bankSends(...transactions);
    await run("run-1");
    await expect(review()).resolves.toEqual({ out: false });

    account = await createAccount(owner, "credit_card");
    bankSends(...transactions.map((item) => ({ ...item, id: `card-${item.id}` })));
    await run("run-2");

    await expect(review()).resolves.toEqual({ out: false, "card-out": false, "card-in": false });
  });

  it("goes on after a page with nothing to import", async () => {
    bankSends(on("2026-03-01", "in", { type: "CREDIT" }), on("2026-03-02", "out"));
    pluggy.pageSize = 1;

    await run("run-1");

    await expect(review()).resolves.toEqual({ out: false });
  });

  it("changes nothing when the same page is read twice", async () => {
    bankSends(on("2026-03-01", "a"), on("2026-03-02", "b"));
    await readPages("run-1");
    const before = await snapshot();

    await readPages("run-1");

    await expect(snapshot()).resolves.toEqual(before);
    await expect(service.countNew(owner, "run-1")).resolves.toBe(2);
  });

  it.each([
    ["the authentication", "authError"],
    ["the list", "transactionsError"],
  ] as const)("fails, without saving, when Pluggy refuses %s", async (_, error) => {
    bankSends(on("2026-03-01", "a"));
    pluggy[error] = 401;

    await expect(readPages("run-1")).rejects.toMatchObject({
      code: "PLUGGY_UNAVAILABLE",
      cause: { name: "PluggyError", kind: "unauthorized" },
    });
    await expect(review()).resolves.toEqual({});
  });

  it("does not read Pluggy for someone who does not own the keys", async () => {
    const other = await createUser();
    const otherAccount = await createAccount(other);

    await expect(
      service.importPage(other, otherAccount, { runId: "run-1", from, after: null }),
    ).rejects.toMatchObject({ code: "PLUGGY_NOT_CONFIGURED" });
    expect(pluggy.fetch).not.toHaveBeenCalled();
  });
});

describe("rules", () => {
  const rule = () =>
    rules.create(
      owner,
      crypto.randomUUID(),
      { text: "loja", matchText: "loja", ignoredReason: "other" },
      false,
    );

  it("categorizes what a synchronization sees for the first time, and only that", async () => {
    bankSends(on("2026-03-01", "old", { description: "Loja Exemplo" }));
    await run("run-1");
    await rule();
    bankSends(
      on("2026-03-01", "old", { description: "Loja Exemplo" }),
      on("2026-03-02", "new", { description: "Loja Exemplo" }),
    );

    await run("run-2");

    const [, added] = await storedTransactions(owner);
    await expect(storedCorrections(owner)).resolves.toEqual([
      { transaction_id: added?.id, category_id: null, ignored_reason: "other" },
    ]);
  });

  it("does not give old transactions a result when a new connection changes their IDs", async () => {
    bankSends(on("2026-03-01", "old", { description: "Loja Exemplo" }));
    await run("run-1");
    await rule();
    bankSends(on("2026-03-01", "new", { description: "Loja Exemplo" }));

    await run("run-2");

    await expect(storedTransactions(owner)).resolves.toHaveLength(1);
    await expect(storedCorrections(owner)).resolves.toEqual([]);
  });
});

describe("finish", () => {
  it("marks what Pluggy stopped sending", async () => {
    bankSends(on("2026-03-01", "a"), on("2026-03-02", "b"), on("2026-03-03", "c"));
    await run("run-1");
    await expect(review()).resolves.toEqual({ a: false, b: false, c: false });

    bankSends(on("2026-03-01", "a"), on("2026-03-03", "c"));
    await run("run-2");

    await expect(review()).resolves.toEqual({ a: false, b: true, c: false });
  });

  it("marks a future installment that was cancelled", async () => {
    bankSends(on("2026-03-01", "a"), on("2026-12-01", "future"));
    await run("run-1");
    bankSends(on("2026-03-01", "a"));

    await run("run-2");

    await expect(review()).resolves.toEqual({ a: false, future: true });
  });

  it("changes nothing when it runs twice", async () => {
    bankSends(on("2026-03-01", "a"), on("2026-03-02", "gone"), on("2026-03-03", "old-id"));
    await run("run-1");
    bankSends(on("2026-03-01", "a"), on("2026-03-03", "new-id"));
    await run("run-2");
    const before = await snapshot();
    expect(before).toHaveLength(3);

    await service.finish(owner, account, { runId: "run-2", from });
    await expect(snapshot()).resolves.toEqual(before);

    await run("run-2");
    await expect(snapshot()).resolves.toEqual(before);
    await expect(service.countNew(owner, "run-2")).resolves.toBe(0);
  });

  it("marks nothing after an empty answer", async () => {
    bankSends(on("2026-03-01", "a"));
    await run("run-1");
    bankSends();

    await run("run-2");

    await expect(review()).resolves.toEqual({ a: false });
  });

  it("does not mark what is before the period", async () => {
    bankSends(on("2026-01-31", "before"), on("2026-02-01", "first"), on("2026-02-02", "gone"));
    await run("run-1");
    bankSends(on("2026-02-01", "first"));

    await run("run-2", "2026-02-01");

    await expect(review()).resolves.toEqual({ before: false, first: false, gone: true });
  });

  it("does not mark what is older than the oldest one received", async () => {
    bankSends(on("2026-01-10", "forgotten"), on("2026-03-01", "a"), on("2026-03-02", "gone"));
    await run("run-1");
    bankSends(on("2026-03-01", "a"));

    await run("run-2");

    await expect(review()).resolves.toEqual({ forgotten: false, a: false, gone: true });
  });

  it("compares with the period the day that the bank sent, and not the one of the installment", async () => {
    account = await createAccount(owner, "credit_card");
    const late = on("2026-03-10", "late", {
      creditCardMetadata: {
        installmentNumber: 2,
        totalInstallments: 3,
        purchaseDate: "2026-01-10T03:00:00.000Z",
      },
    });
    bankSends(on("2026-02-20", "forgotten"), late);
    await run("run-1");
    bankSends(late);

    await run("run-2");

    const stored = await storedTransactions(owner);
    expect(stored.map(({ date }) => date)).toEqual(["2026-02-20", "2026-02-10"]);
    await expect(review()).resolves.toEqual({ forgotten: false, late: false });
  });

  it("does not touch another account of the user", async () => {
    const first = account;
    bankSends(on("2026-03-01", "a"));
    await run("run-1");

    account = await createAccount(owner);
    bankSends(on("2026-03-01", "b"));
    await run("run-2");

    expect(first.id).not.toBe(account.id);
    await expect(review()).resolves.toEqual({ a: false, b: false });
  });

  it("keeps every record when a new connection changes all the IDs", async () => {
    const days = Array.from({ length: 28 }, (_, day) => `2026-02-${`${day + 1}`.padStart(2, "0")}`);
    const sent = (prefix: string) =>
      days.flatMap((day) =>
        Array.from({ length: 10 }, (_, index) =>
          on(day, `${prefix}-${day}-${index}`, { amount: -(index + 1) }),
        ),
      );
    bankSends(...sent("old"));
    await run("run-1");
    const before = await snapshot();
    bankSends(...sent("new"));
    pluggy.pageSize = 100;

    await run("run-2");

    await expect(snapshot()).resolves.toEqual(
      before.map((transaction) => ({
        ...transaction,
        pluggy_transaction_id: transaction.pluggy_transaction_id.replace("old", "new"),
        last_seen_run_id: "run-2",
      })),
    );
    expect(before).toHaveLength(280);
    await expect(service.countNew(owner, "run-2")).resolves.toBe(0);
  });

  it("keeps the correction through another read and a change of ID", async () => {
    bankSends(on("2026-03-01", "old"));
    await run("run-1");
    const [{ id } = { id: "" }] = await storedTransactions(owner);
    await repository.correct(owner, id, { ignoredReason: "returned" });
    const corrected = [{ transaction_id: id, category_id: null, ignored_reason: "returned" }];

    await run("run-2");
    await expect(storedCorrections(owner)).resolves.toEqual(corrected);

    bankSends(on("2026-03-01", "new"));
    await run("run-3");

    await expect(review()).resolves.toEqual({ new: false });
    await expect(storedCorrections(owner)).resolves.toEqual(corrected);
  });

  it("keeps the correction made on what came with a new ID before the run ended", async () => {
    bankSends(on("2026-03-01", "old"));
    await run("run-1");
    const [{ id } = { id: "" }] = await storedTransactions(owner);
    bankSends(on("2026-03-01", "new"));
    await readPages("run-2");
    const duplicate = (await storedTransactions(owner)).find((stored) => stored.id !== id);
    await repository.correct(owner, duplicate?.id ?? "", { ignoredReason: "returned" });

    await service.finish(owner, account, { runId: "run-2", from });

    await expect(review()).resolves.toEqual({ new: false });
    await expect(storedCorrections(owner)).resolves.toEqual([
      { transaction_id: id, category_id: null, ignored_reason: "returned" },
    ]);
  });

  const padaria = { description: "Padaria", searchText: "padaria" };

  it("keeps the name through another read, a new bank description and a change of ID", async () => {
    bankSends(on("2026-03-01", "old"));
    await run("run-1");
    const [{ id } = { id: "" }] = await storedTransactions(owner);
    await repository.rename(owner, id, padaria);

    bankSends(on("2026-03-01", "old", { description: "Outra Loja" }));
    await run("run-2");
    bankSends(on("2026-03-01", "new", { description: "Outra Loja" }));
    await run("run-3");

    await expect(storedTransactions(owner)).resolves.toMatchObject([
      {
        id,
        pluggy_transaction_id: "new",
        description: "Outra Loja",
        own_description: "Padaria",
        own_search_text: "padaria",
      },
    ]);
  });

  it("keeps the name given to what came with a new ID before the run ended", async () => {
    bankSends(on("2026-03-01", "old"));
    await run("run-1");
    const [{ id } = { id: "" }] = await storedTransactions(owner);
    bankSends(on("2026-03-01", "new"));
    await readPages("run-2");
    const duplicate = (await storedTransactions(owner)).find((stored) => stored.id !== id);
    await repository.rename(owner, duplicate?.id ?? "", padaria);

    await service.finish(owner, account, { runId: "run-2", from });

    await expect(storedTransactions(owner)).resolves.toMatchObject([
      { id, pluggy_transaction_id: "new", own_description: "Padaria" },
    ]);
  });

  it("keeps the chosen month through another read and a change of ID", async () => {
    bankSends(on("2026-03-01", "old"));
    await run("run-1");
    const [{ id } = { id: "" }] = await storedTransactions(owner);
    await repository.moveToMonth(owner, id, "2026-02");

    bankSends(on("2026-03-01", "old", { description: "Outra Loja" }));
    await run("run-2");
    bankSends(on("2026-03-01", "new", { description: "Outra Loja" }));
    await run("run-3");

    await expect(storedTransactions(owner)).resolves.toMatchObject([
      { id, pluggy_transaction_id: "new", date: "2026-03-01", month: "2026-02" },
    ]);
  });

  it("keeps the month chosen for what came with a new ID before the run ended", async () => {
    bankSends(on("2026-03-01", "old"));
    await run("run-1");
    const [{ id } = { id: "" }] = await storedTransactions(owner);
    bankSends(on("2026-03-01", "new"));
    await readPages("run-2");
    const duplicate = (await storedTransactions(owner)).find((stored) => stored.id !== id);
    await repository.moveToMonth(owner, duplicate?.id ?? "", "2026-02");

    await service.finish(owner, account, { runId: "run-2", from });

    await expect(storedTransactions(owner)).resolves.toMatchObject([
      { id, pluggy_transaction_id: "new", month: "2026-02" },
    ]);
  });

  it("pairs one to one equal transactions of the same day", async () => {
    bankSends(on("2026-03-01", "a"), on("2026-03-01", "b"));
    await run("run-1");
    const before = await storedTransactions(owner);
    expect(before).toHaveLength(2);
    bankSends(on("2026-03-01", "c"), on("2026-03-01", "d"));

    await run("run-2");

    await expect(review()).resolves.toEqual({ c: false, d: false });
    const after = await storedTransactions(owner);
    expect(after.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
  });

  it("marks the one without a pair when fewer equal transactions come back", async () => {
    bankSends(on("2026-03-01", "a"), on("2026-03-01", "b"));
    await run("run-1");
    bankSends(on("2026-03-01", "c"));

    await run("run-2");

    const marks = Object.values(await review()).sort();
    expect(marks).toEqual([false, true]);
  });

  it("adds the one without a pair when more equal transactions come", async () => {
    bankSends(on("2026-03-01", "a"));
    await run("run-1");
    bankSends(on("2026-03-01", "b"), on("2026-03-01", "c"));

    await run("run-2");

    await expect(review()).resolves.toEqual({ b: false, c: false });
    await expect(service.countNew(owner, "run-2")).resolves.toBe(1);
  });

  it("does not pair with an equal transaction that is still there", async () => {
    bankSends(on("2026-03-01", "a"));
    await run("run-1");
    bankSends(on("2026-03-01", "a"), on("2026-03-01", "b"));

    await run("run-2");

    await expect(review()).resolves.toEqual({ a: false, b: false });
  });

  it("clears the mark when the transaction comes back", async () => {
    const all = [on("2026-03-01", "a"), on("2026-03-02", "b")];
    bankSends(...all);
    await run("run-1");
    bankSends(on("2026-03-01", "a"));
    await run("run-2");
    await expect(review()).resolves.toEqual({ a: false, b: true });
    bankSends(...all);

    await run("run-3");

    await expect(review()).resolves.toEqual({ a: false, b: false });
    await expect(service.countNew(owner, "run-3")).resolves.toBe(0);
  });

  it("clears the mark when the transaction comes back with another ID", async () => {
    bankSends(on("2026-03-01", "a"), on("2026-03-02", "b"));
    await run("run-1");
    bankSends(on("2026-03-01", "a"));
    await run("run-2");
    bankSends(on("2026-03-01", "a"), on("2026-03-02", "c"));

    await run("run-3");

    await expect(review()).resolves.toEqual({ a: false, c: false });
  });

  it("does not mark again what the user kept, until it comes back and is lost again", async () => {
    const all = [on("2026-03-01", "a"), on("2026-03-02", "b")];
    bankSends(...all);
    await run("run-1");
    bankSends(on("2026-03-01", "a"));
    await run("run-2");
    const missing = (await storedTransactions(owner)).find((stored) => stored.missing_since);
    await repository.keep(owner, missing?.id ?? "");

    await run("run-3");
    await expect(review()).resolves.toEqual({ a: false, b: false });

    bankSends(...all);
    await run("run-4");
    bankSends(on("2026-03-01", "a"));
    await run("run-5");
    await expect(review()).resolves.toEqual({ a: false, b: true });
  });

  describe("after runs that stopped before the end", () => {
    const days = ["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05"];
    const sent = (prefix: string) => days.map((day, index) => on(day, `${prefix}-${index}`));
    const allSeen = (prefix: string) =>
      Object.fromEntries(days.map((_, index) => [`${prefix}-${index}`, false]));

    async function readUntilPage(lastPage: number, runId: string) {
      let after: string | null = null;
      for (let page = 1; page <= lastPage; page++) {
        after = await service.importPage(owner, account, { runId, from, after });
      }
      pluggy.transactionsError = 503;
      await expect(
        service.importPage(owner, account, { runId, from, after }),
      ).rejects.toMatchObject({ code: "PLUGGY_UNAVAILABLE" });
      pluggy.transactionsError = undefined;
    }

    beforeEach(() => {
      pluggy.pageSize = 2;
    });

    it("keeps every record when a new connection failed on the second page", async () => {
      bankSends(...sent("old"));
      await run("run-1");
      const before = await storedTransactions(owner);
      bankSends(...sent("new"));

      await readUntilPage(1, "run-2");
      await expect(storedTransactions(owner)).resolves.toHaveLength(7);
      await run("run-3");

      await expect(review()).resolves.toEqual(allSeen("new"));
      const after = await storedTransactions(owner);
      expect(after.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
      await expect(service.countNew(owner, "run-3")).resolves.toBe(0);

      const repeated = await snapshot();
      await run("run-3");
      await expect(snapshot()).resolves.toEqual(repeated);
    });

    it("keeps every record when it failed several times", async () => {
      bankSends(...sent("old"));
      await run("run-1");
      const before = await storedTransactions(owner);

      bankSends(...sent("new"));
      await readUntilPage(1, "run-2");
      await readUntilPage(2, "run-3");
      await readUntilPage(1, "run-4");
      await run("run-5");

      await expect(review()).resolves.toEqual(allSeen("new"));
      const after = await storedTransactions(owner);
      expect(after.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
    });

    it("pairs one to one equal transactions that came in different runs", async () => {
      pluggy.pageSize = 1;
      bankSends(on("2026-03-01", "a"), on("2026-03-01", "b"));
      await run("run-1");
      const before = await storedTransactions(owner);
      bankSends(on("2026-03-01", "c"), on("2026-03-01", "d"));
      await readUntilPage(1, "run-2");

      await run("run-3");

      await expect(review()).resolves.toEqual({ c: false, d: false });
      const after = await storedTransactions(owner);
      expect(after.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
    });

    it("counts only what is new in the run", async () => {
      bankSends(...sent("old"));
      await run("run-1");
      bankSends(...sent("new"), on("2026-03-06", "added"));
      await readUntilPage(1, "run-2");

      await run("run-3");

      await expect(review()).resolves.toEqual({ ...allSeen("new"), added: false });
      await expect(service.countNew(owner, "run-3")).resolves.toBe(1);
    });
  });

  it.each([
    ["the same page", 500],
    ["two pages", 1],
  ])("marks one of two equal transactions that came together in %s", async (_, pageSize) => {
    pluggy.pageSize = pageSize;
    bankSends(on("2026-03-01", "a"), on("2026-03-01", "b"));
    await run("run-1");
    bankSends(on("2026-03-01", "b"));

    await run("run-2");

    await expect(review()).resolves.toEqual({ a: true, b: false });
  });

  it.each([
    ["the same page", 500],
    ["two pages", 1],
  ])("marks the older of two equal transactions after both came in %s", async (_, pageSize) => {
    pluggy.pageSize = pageSize;
    bankSends(on("2026-03-01", "a"));
    await run("run-1");
    bankSends(on("2026-03-01", "a"), on("2026-03-01", "b"));
    await run("run-2");
    bankSends(on("2026-03-01", "b"));

    await run("run-3");

    await expect(review()).resolves.toEqual({ a: true, b: false });
    await run("run-4");
    await expect(review()).resolves.toEqual({ a: true, b: false });
  });

  it("pairs what lost its ID when an equal transaction is still there", async () => {
    bankSends(on("2026-03-01", "a"), on("2026-03-01", "b"));
    await run("run-1");
    bankSends(on("2026-03-01", "b"), on("2026-03-01", "c"));

    await run("run-2");

    await expect(review()).resolves.toEqual({ b: false, c: false });
  });

  it("takes out of review what comes back with another ID in a run that stops", async () => {
    bankSends(on("2026-03-01", "a"), on("2026-03-02", "b"));
    await run("run-1");
    bankSends(on("2026-03-01", "x", { amount: 99 }), on("2026-03-02", "b"));
    await run("run-2");
    await expect(review()).resolves.toEqual({ a: true, x: false, b: false });
    const missing = (await storedTransactions(owner)).find((stored) => stored.missing_since);

    bankSends(on("2026-03-01", "c"), on("2026-03-01", "x", { amount: 99 }), on("2026-03-02", "b"));
    await readPages("run-3");
    await run("run-4");

    await expect(review()).resolves.toEqual({ c: false, x: false, b: false });
    const stored = await storedTransactions(owner);
    expect(stored.find((transaction) => transaction.pluggy_transaction_id === "c")?.id).toBe(
      missing?.id,
    );
  });
});

describe("with a month to start from", () => {
  const starts = new ImportStartRepository(createDatabase(env.DB));

  it("does not bring back what is before it when the bank sends everything with new IDs", async () => {
    bankSends(on("2026-05-10", "may"), on("2026-06-10", "june"));
    await run("run-1");
    await starts.save(owner, "2026-06");

    bankSends(on("2026-05-10", "new-may"), on("2026-06-10", "new-june"));
    await run("run-2");

    await expect(review()).resolves.toEqual({ "new-june": false });
  });

  it("does not take for vanished one from before it that the user moved to a month that is kept", async () => {
    bankSends(on("2026-05-10", "older"), on("2026-05-31", "moved"), on("2026-06-10", "june"));
    await run("run-1");
    for (const { id } of await storedTransactions(owner)) {
      await repository.moveToMonth(owner, id, "2026-06");
    }
    await starts.save(owner, "2026-06");

    // What vanishes is looked for from the oldest one received, which has to be before the other.
    bankSends(on("2026-05-10", "older"), on("2026-05-31", "new-moved"), on("2026-06-10", "june"));
    await run("run-2");

    await expect(review()).resolves.toEqual({ older: false, moved: false, june: false });
  });
});
