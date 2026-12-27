import { env } from "cloudflare:workers";
import { AccountsRepository } from "@worker/modules/accounts/accounts.repository";
import { AccountsService } from "@worker/modules/accounts/accounts.service";
import { BankSyncService } from "@worker/modules/accounts/bank-sync.service";
import { PluggyClient } from "@worker/modules/pluggy/pluggy.client";
import { PluggyService } from "@worker/modules/pluggy/pluggy.service";
import { TransactionImportService } from "@worker/modules/transactions/transaction-import.service";
import { TransactionsRepository } from "@worker/modules/transactions/transactions.repository";
import { createDatabase } from "@worker/platform/database/database";
import { createLogger } from "@worker/platform/logger/logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createUser } from "../../../../test/worker/create-user";
import { type FakeAccount, fakePluggy } from "../../../../test/worker/fake-pluggy";
import { deliver, deliverOnce, fakeSyncQueue } from "../../../../test/worker/fake-sync-queue";
import { storedTransactions } from "../../../../test/worker/stored-transactions";
import { firstDayToRead } from "./read-period";
import { SyncConsumer } from "./sync.consumer";
import type { SyncMessage } from "./sync.messages";
import { SyncRepository } from "./sync.repository";
import { SyncService } from "./sync.service";

const database = createDatabase(env.DB);
const accountsRepository = new AccountsRepository(database);
const repository = new SyncRepository(database);
const logger = createLogger();

const itemId = "11111111-1111-4111-8111-111111111111";
const otherItemId = "22222222-2222-4222-8222-222222222222";
const checking: FakeAccount = { id: "checking", name: "Conta corrente", number: "12345-0" };
const card: FakeAccount = { id: "card", name: "Cartão", type: "CREDIT", number: "9999" };
const digital: FakeAccount = { id: "digital", name: "Conta digital", number: "55555-5" };

let owner: string;
let pluggy: ReturnType<typeof fakePluggy>;
let queue: ReturnType<typeof fakeSyncQueue>;
let banks: BankSyncService;
let transactions: TransactionImportService;
let service: SyncService;
let consume: SyncConsumer["consume"];

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(logger, "warn").mockImplementation(() => {});
  vi.spyOn(logger, "error").mockImplementation(() => {});

  owner = await createUser();
  queue = fakeSyncQueue();
  pluggy = fakePluggy({
    [itemId]: { accounts: [checking, card] },
    [otherItemId]: { accounts: [digital] },
  });
  const pluggyService = new PluggyService({
    userId: owner,
    client: new PluggyClient({
      clientId: "fake-client-id",
      clientSecret: "fake-client-secret",
      fetch: pluggy.fetch,
      retryPauseMs: 0,
    }),
  });
  banks = new BankSyncService(accountsRepository, pluggyService, logger);
  transactions = new TransactionImportService(new TransactionsRepository(database), pluggyService);
  service = new SyncService({
    repository,
    pluggy: pluggyService,
    accounts: new AccountsService(accountsRepository, pluggyService),
    banks,
    transactions,
    queue,
    logger,
  });
  consume = new SyncConsumer(service, logger).consume;

  await banks.addBank(owner, { name: "Banco Exemplo", itemId });
  await banks.addBank(owner, { name: "Banco Modelo", itemId: otherItemId });
  pluggy.fetch.mockClear();
});

async function accountIdOf(pluggyAccountId: string) {
  const accounts = await accountsRepository.listAccounts(owner);
  const account = accounts.find((candidate) => candidate.pluggyAccountId === pluggyAccountId);
  if (!account) {
    throw new Error(`No account ${pluggyAccountId}`);
  }
  return account.id;
}

async function turnOn(...pluggyAccountIds: string[]) {
  for (const id of pluggyAccountIds) {
    await accountsRepository.updateAccount(owner, await accountIdOf(id), { syncEnabled: true });
  }
}

function daysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

async function take(pluggyAccountId?: string): Promise<SyncMessage> {
  const accountId = pluggyAccountId && (await accountIdOf(pluggyAccountId));
  const index = queue.waiting.findIndex(
    (message) => !accountId || ("accountId" in message && message.accountId === accountId),
  );
  const [message] = index < 0 ? [] : queue.waiting.splice(index, 1);
  if (!message) {
    throw new Error("No message is waiting");
  }
  return message;
}

async function deliverAll() {
  while (queue.waiting.length) {
    await deliver(consume, await take());
  }
}

async function runAll() {
  await service.start(owner);
  await deliverAll();
  return service.getStatus(owner);
}

const savedIds = async () =>
  (await storedTransactions(owner)).map((stored) => stored.pluggy_transaction_id).sort();

const missingIds = async () =>
  (await storedTransactions(owner))
    .filter((stored) => stored.missing_since !== null)
    .map((stored) => stored.pluggy_transaction_id);

/** The first day asked for in each page of an account that was read. */
const daysRead = (pluggyAccountId: string) =>
  pluggy.fetch.mock.calls
    .map(([url]) => new URL(String(url)))
    .filter(({ searchParams }) => searchParams.get("accountId") === pluggyAccountId)
    .map(({ searchParams }) => searchParams.get("dateFrom"));

const stopFor = (milliseconds: number) =>
  env.DB.prepare("UPDATE sync_run SET updated_at = ? WHERE user_id = ?")
    .bind(Date.now() - milliseconds, owner)
    .run();

describe("a run", () => {
  it("reads the banks and then every account that is on", async () => {
    await turnOn("checking", "digital");
    pluggy.transactions = {
      checking: [{ id: "a", date: daysAgo(3) }],
      card: [{ id: "off", date: daysAgo(2) }],
      digital: [{ id: "b", date: daysAgo(1) }],
    };
    await expect(service.getStatus(owner)).resolves.toEqual({
      state: "idle",
      lastCompletedAt: null,
      added: 0,
      failedAccountIds: [],
    });

    await expect(service.start(owner)).resolves.toEqual({
      state: "running",
      lastCompletedAt: null,
      added: 0,
      failedAccountIds: [],
    });
    await deliverAll();

    await expect(service.getStatus(owner)).resolves.toEqual({
      state: "finished",
      lastCompletedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
      added: 2,
      failedAccountIds: [],
    });
    await expect(savedIds()).resolves.toEqual(["a", "b"]);
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("reads one page for each message, all from the same day, and only then finishes", async () => {
    await turnOn("checking");
    pluggy.pageSize = 2;
    pluggy.transactions.checking = ["a", "b", "c", "d", "e"].map((id) => ({
      id,
      date: daysAgo(3),
    }));
    await service.start(owner);
    await deliver(consume, await take());

    for (const saved of [2, 4, 5]) {
      await deliver(consume, await take());
      await expect(savedIds()).resolves.toHaveLength(saved);
      await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "running" });
    }
    expect(queue.waiting).toEqual([expect.objectContaining({ type: "finish" })]);
    await deliverAll();

    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "finished", added: 5 });
    const from = firstDayToRead(new Date(), null);
    expect(daysRead("checking")).toEqual([from, from, from]);
  });

  it("ends when the last account does, in whatever order they end", async () => {
    await turnOn("checking", "card", "digital");
    await service.start(owner);
    await deliver(consume, await take());

    for (const id of ["digital", "checking", "card"]) {
      await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "running" });
      await deliver(consume, await take(id));
      await deliver(consume, await take(id));
    }

    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "finished" });
  });

  it("ends after the banks when no account is on", async () => {
    await service.start(owner);
    await deliver(consume, await take());

    expect(queue.waiting).toEqual([]);
    await expect(service.getStatus(owner)).resolves.toEqual({
      state: "finished",
      lastCompletedAt: expect.any(String),
      added: 0,
      failedAccountIds: [],
    });
    expect(daysRead("checking")).toEqual([]);
  });

  it("reads more accounts than the queue takes at once", async () => {
    const accounts = Array.from({ length: 101 }, (_, index) => ({
      id: `many-${index}`,
      name: "Conta",
      number: `${1000 + index}`,
    }));
    pluggy.items[otherItemId] = { accounts };
    await banks.readBanks(owner);
    await env.DB.prepare(
      "UPDATE bank_account SET sync_enabled = 1 WHERE user_id = ? AND pluggy_account_id LIKE 'many-%'",
    )
      .bind(owner)
      .run();
    await service.start(owner);

    await expect(deliver(consume, await take())).resolves.toBe(1);

    const sent = queue.waiting.map((message) => "accountId" in message && message.accountId);
    expect(new Set(sent).size).toBe(101);
  });

  it("does not read the accounts of a bank that could not be read", async () => {
    await turnOn("checking", "digital");
    pluggy.items[otherItemId] = { itemError: 401 };

    await expect(runAll()).resolves.toMatchObject({ state: "finished", failedAccountIds: [] });

    expect(daysRead("checking")).toHaveLength(1);
    expect(daysRead("digital")).toEqual([]);
  });
});

describe("the period", () => {
  it("is of 90 days before the last complete read, and a read that failed does not count", async () => {
    await turnOn("checking");
    await runAll();
    const [{ lastReadAt } = { lastReadAt: null }] = await repository.listLastReads(owner);
    expect(lastReadAt).toBeInstanceOf(Date);
    const longAgo = new Date("2026-01-20T12:00:00Z");
    await env.DB.prepare("UPDATE account_sync SET last_read_at = ? WHERE user_id = ?")
      .bind(longAgo.getTime(), owner)
      .run();

    pluggy.fetch.mockClear();
    pluggy.transactionsError = 401;
    await runAll();
    pluggy.transactionsError = undefined;
    await runAll();

    expect(daysRead("checking")).toEqual(["2025-10-22", "2025-10-22"]);
    const [after] = await repository.listLastReads(owner);
    expect(after?.lastReadAt?.getTime()).toBeGreaterThan(longAgo.getTime());
  });

  it("starts again for a new connection, which keeps the records", async () => {
    await turnOn("checking");
    pluggy.transactions.checking = [{ id: "old", date: daysAgo(200) }];
    await runAll();
    const before = await storedTransactions(owner);
    pluggy.items[itemId] = { accounts: [{ ...checking, id: "checking-again" }, card] };
    pluggy.transactions = { "checking-again": [{ id: "new", date: daysAgo(200) }] };

    // The first read of the new connection fails, and must not count as one.
    pluggy.transactionsError = 401;
    await runAll();
    pluggy.transactionsError = undefined;
    await expect(runAll()).resolves.toMatchObject({ state: "finished", added: 0 });

    const from = firstDayToRead(new Date(), null);
    expect(daysRead("checking-again")).toEqual([from, from]);
    const after = await storedTransactions(owner);
    expect(after.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
    await expect(savedIds()).resolves.toEqual(["new"]);
    await expect(missingIds()).resolves.toEqual([]);
  });

  it("does not move until the first read of a new connection ends", async () => {
    await turnOn("checking");
    const oldest = daysAgo(362);
    pluggy.transactions.checking = [{ id: "old", date: oldest }];
    await runAll();
    const before = await storedTransactions(owner);
    pluggy.items[itemId] = { accounts: [{ ...checking, id: "checking-again" }, card] };
    pluggy.transactions = { "checking-again": [{ id: "new", date: oldest }] };
    const from = firstDayToRead(new Date(), null);
    await service.start(owner);
    await deliver(consume, await take());
    await deliver(consume, await take());
    await expect(savedIds()).resolves.toEqual(["new", "old"]);
    queue.waiting.length = 0;

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 10 * 24 * 60 * 60 * 1000 });
    await expect(runAll()).resolves.toMatchObject({ state: "finished", added: 0 });

    await expect(savedIds()).resolves.toEqual(["new"]);
    const after = await storedTransactions(owner);
    expect(after.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
    await expect(missingIds()).resolves.toEqual([]);
    expect(daysRead("checking-again")).toEqual([from, from]);
  });
});

describe("start", () => {
  it("returns the run that is going, without confirming what appeared meanwhile", async () => {
    await turnOn("checking");
    await service.start(owner);
    pluggy.items[itemId] = { accounts: [checking, card, { ...card, id: "new", number: "1111" }] };
    await deliver(consume, await take());
    const run = await repository.findRun(owner);

    await expect(service.start(owner)).resolves.toMatchObject({ state: "running" });

    await expect(repository.findRun(owner)).resolves.toEqual(run);
    expect(queue.waiting).toHaveLength(1);
    const accounts = await accountsRepository.listAccounts(owner);
    expect(
      Object.fromEntries(accounts.map((item) => [item.pluggyAccountId, !!item.reviewedAt])),
    ).toEqual({ checking: true, card: true, digital: true, new: false });
  });

  it("starts one run when asked twice at the same time", async () => {
    const answers = await Promise.all([service.start(owner), service.start(owner)]);
    expect(answers.map(({ state }) => state)).toEqual(["running", "running"]);
    expect(queue.waiting).toHaveLength(1);
    await deliverAll();

    await Promise.all([service.start(owner), service.start(owner)]);
    expect(queue.waiting).toHaveLength(1);
  });

  it("does not leave a run going when its message cannot be sent", async () => {
    queue.send.mockRejectedValueOnce(new Error("The queue is down"));

    await expect(service.start(owner)).rejects.toThrow("The queue is down");

    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "failed" });
    await expect(runAll()).resolves.toMatchObject({ state: "finished" });
  });

  it("reports that the message was not sent and logs that the run could not be marked", async () => {
    queue.send.mockRejectedValueOnce(new Error("The queue is down"));
    vi.spyOn(repository, "failRun").mockRejectedValueOnce(new Error("D1_ERROR: down"));

    await expect(service.start(owner)).rejects.toThrow("The queue is down");

    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ source: "database", userId: owner }),
      "failure",
    );
  });

  it("refuses who does not own the keys, without starting anything", async () => {
    const other = await createUser();

    await expect(service.start(other)).rejects.toMatchObject({ code: "PLUGGY_NOT_CONFIGURED" });

    await expect(service.getStatus(other)).resolves.toMatchObject({ state: "idle" });
    expect(queue.waiting).toEqual([]);
  });
});

describe("a repeated message", () => {
  it("changes nothing, whichever it is", async () => {
    await turnOn("checking", "card");
    pluggy.pageSize = 1;
    pluggy.transactions = {
      checking: [
        { id: "a", date: daysAgo(3) },
        { id: "b", date: daysAgo(2) },
      ],
      card: [{ id: "c", date: daysAgo(1) }],
    };
    await service.start(owner);
    while (queue.waiting.length) {
      const message = await take();
      await deliver(consume, message);
      await deliver(consume, message);
    }

    await expect(service.getStatus(owner)).resolves.toMatchObject({
      state: "finished",
      added: 3,
      failedAccountIds: [],
    });
    await expect(savedIds()).resolves.toEqual(["a", "b", "c"]);
    await expect(missingIds()).resolves.toEqual([]);
  });

  it("does nothing after the run ended", async () => {
    await turnOn("checking");
    await service.start(owner);
    const delivered: SyncMessage[] = [];
    while (queue.waiting.length) {
      const message = await take();
      delivered.push(message);
      await deliver(consume, message);
    }
    const run = await repository.findRun(owner);
    pluggy.fetch.mockClear();

    for (const message of delivered) {
      await deliver(consume, message);
    }

    expect(delivered.map(({ type }) => type)).toEqual(["banks", "page", "finish"]);
    expect(queue.waiting).toEqual([]);
    expect(pluggy.fetch).not.toHaveBeenCalled();
    await expect(repository.findRun(owner)).resolves.toEqual(run);
  });

  it("sends again only the messages of the accounts that did not end", async () => {
    await turnOn("checking", "digital");
    await service.start(owner);
    const message = await take();
    vi.spyOn(repository, "endBanks").mockRejectedValueOnce(new Error("D1_ERROR: locked"));
    await expect(deliverOnce(consume, message)).resolves.toBe("retry");
    await deliver(consume, await take("checking"));
    await deliver(consume, await take("checking"));
    queue.waiting.length = 0;

    await expect(deliverOnce(consume, message, 2)).resolves.toBe("done");

    expect(queue.waiting).toEqual([
      expect.objectContaining({ type: "page", accountId: await accountIdOf("digital") }),
    ]);
    await deliverAll();
    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "finished" });
  });

  it("cannot fail a run whose accounts are being read", async () => {
    await turnOn("checking");
    await service.start(owner);
    const message = await take();
    await deliver(consume, message);
    queue.sendBatch.mockRejectedValue(new Error("The queue is down"));
    vi.spyOn(banks, "readBanks").mockRejectedValue(new TypeError("Unexpected"));

    await expect(deliver(consume, message)).resolves.toBe(1);
    await service.fail(message);

    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "running" });
    await deliverAll();
    await expect(service.getStatus(owner)).resolves.toMatchObject({
      state: "finished",
      failedAccountIds: [],
    });
  });
});

describe("a run that stops", () => {
  it("is interrupted after five minutes, and then another one takes its place", async () => {
    await turnOn("checking");
    pluggy.transactions.checking = [{ id: "a", date: daysAgo(3) }];
    await service.start(owner);
    await deliver(consume, await take());
    const late = await take();

    await stopFor(4 * 60 * 1000);
    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "running" });
    await stopFor(5 * 60 * 1000);
    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "interrupted" });

    await expect(service.start(owner)).resolves.toMatchObject({ state: "running" });
    const run = await repository.findRun(owner);
    pluggy.fetch.mockClear();
    await deliver(consume, late);
    await deliver(consume, { ...late, type: "finish" });
    await deliver(consume, { ...late, type: "banks" });
    expect(pluggy.fetch).not.toHaveBeenCalled();
    await expect(savedIds()).resolves.toEqual([]);
    await expect(repository.findRun(owner)).resolves.toEqual(run);

    await deliverAll();
    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "finished", added: 1 });
  });

  it("goes on when its message arrives after all", async () => {
    await turnOn("checking");
    await service.start(owner);
    await deliver(consume, await take());
    await stopFor(10 * 60 * 1000);

    await deliver(consume, await take());

    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "running" });
  });

  it("stays interrupted when a message that is already done arrives again", async () => {
    await turnOn("checking", "digital");
    await service.start(owner);
    const first = await take();
    await deliver(consume, first);
    const page = await take("checking");
    await deliver(consume, page);
    const finish = await take("checking");
    await deliver(consume, finish);
    queue.waiting.length = 0;
    await stopFor(10 * 60 * 1000);

    for (const message of [first, page, finish]) {
      await deliver(consume, message);
      await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "interrupted" });
    }
  });

  it("is not replaced while one of its steps is still going", async () => {
    await turnOn("checking");
    await service.start(owner);
    await deliver(consume, await take());
    const { runId } = (await repository.findRun(owner)) ?? {};
    await stopFor(10 * 60 * 1000);
    const importPage = transactions.importPage.bind(transactions);
    vi.spyOn(transactions, "importPage").mockImplementationOnce(async (...step) => {
      await service.start(owner);
      return importPage(...step);
    });

    await deliver(consume, await take());

    await expect(repository.findRun(owner)).resolves.toMatchObject({ runId });
    expect(queue.waiting).toEqual([expect.objectContaining({ type: "finish", runId })]);
  });
});

describe("a failure", () => {
  it("of Pluggy in an account fails only that one, at once", async () => {
    await turnOn("checking", "digital");
    pluggy.transactions.digital = [{ id: "b", date: daysAgo(1) }];
    await service.start(owner);
    await deliver(consume, await take());

    pluggy.transactionsError = 401;
    await expect(deliver(consume, await take("checking"))).resolves.toBe(1);
    pluggy.transactionsError = undefined;
    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "running" });
    await deliverAll();

    const accountId = await accountIdOf("checking");
    await expect(service.getStatus(owner)).resolves.toEqual({
      state: "finished",
      lastCompletedAt: expect.any(String),
      added: 1,
      failedAccountIds: [accountId],
    });
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        source: "pluggy",
        kind: "unauthorized",
        userId: owner,
        accountId,
      }),
      "failure",
    );
  });

  it("of a page that points at itself fails the account, instead of reading it forever", async () => {
    await turnOn("checking");
    pluggy.pageSize = 1;
    pluggy.repeatsCursor = true;
    pluggy.transactions.checking = [
      { id: "a", date: daysAgo(3) },
      { id: "b", date: daysAgo(2) },
    ];

    const accountId = await accountIdOf("checking");
    await expect(runAll()).resolves.toMatchObject({
      state: "finished",
      failedAccountIds: [accountId],
    });

    expect(daysRead("checking")).toHaveLength(2);
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        source: "pluggy",
        kind: "invalid_response",
        issues: ["next: custom"],
        userId: owner,
        accountId,
      }),
      "failure",
    );
  });

  it("of Pluggy before the banks fails the run, at once, and another one may start", async () => {
    await turnOn("checking");
    await service.start(owner);
    pluggy.authError = 401;

    await expect(deliver(consume, await take())).resolves.toBe(1);

    expect(queue.waiting).toEqual([]);
    await expect(service.getStatus(owner)).resolves.toEqual({
      state: "failed",
      lastCompletedAt: null,
      added: 0,
      failedAccountIds: [],
    });
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ source: "pluggy", userId: owner }),
      "failure",
    );

    pluggy.authError = undefined;
    await expect(runAll()).resolves.toMatchObject({ state: "finished" });
  });

  it("that was not expected is tried again", async () => {
    await turnOn("checking");
    pluggy.transactions.checking = [{ id: "a", date: daysAgo(3) }];
    vi.spyOn(transactions, "importPage").mockRejectedValueOnce(new TypeError("Unexpected"));
    await service.start(owner);
    await deliver(consume, await take());

    await expect(deliver(consume, await take())).resolves.toBe(2);
    await deliverAll();

    await expect(service.getStatus(owner)).resolves.toMatchObject({
      state: "finished",
      added: 1,
      failedAccountIds: [],
    });
  });

  it("that was not expected fails the account in the last attempt", async () => {
    await turnOn("checking", "digital");
    await service.start(owner);
    await deliver(consume, await take());
    vi.spyOn(transactions, "finish").mockRejectedValue(new TypeError("Unexpected"));
    await deliver(consume, await take("checking"));

    const message = await take("checking");
    await expect(deliverOnce(consume, message, 1)).resolves.toBe("retry");
    await expect(deliverOnce(consume, message, 2)).resolves.toBe("retry");
    await expect(service.getStatus(owner)).resolves.toMatchObject({ failedAccountIds: [] });
    await expect(deliverOnce(consume, message, 3)).resolves.toBe("done");

    vi.mocked(transactions.finish).mockRestore();
    await deliverAll();
    await expect(service.getStatus(owner)).resolves.toMatchObject({
      state: "finished",
      failedAccountIds: [await accountIdOf("checking")],
    });
    expect(logger.error).toHaveBeenCalledTimes(3);
  });

  it("to send the messages of the accounts fails the run in the last attempt", async () => {
    await turnOn("checking");
    await service.start(owner);
    queue.sendBatch.mockRejectedValue(new Error("The queue is down"));

    await expect(deliver(consume, await take())).resolves.toBe(3);

    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "failed" });
  });

  it("that was not expected fails the run in the last attempt to read the banks", async () => {
    vi.spyOn(banks, "readBanks").mockRejectedValue(new TypeError("Unexpected"));
    await service.start(owner);

    await expect(deliver(consume, await take())).resolves.toBe(3);

    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "failed" });
  });

  it("of the banks after every account ended does not count as a complete run", async () => {
    await turnOn("checking");
    await service.start(owner);
    const message = await take();
    vi.spyOn(repository, "endBanks").mockRejectedValueOnce(new Error("D1_ERROR: locked"));
    await expect(deliverOnce(consume, message)).resolves.toBe("retry");
    await deliverAll();
    pluggy.authError = 401;

    await expect(deliverOnce(consume, message, 2)).resolves.toBe("done");

    await expect(service.getStatus(owner)).resolves.toMatchObject({
      state: "failed",
      lastCompletedAt: null,
    });
  });

  it("drops the messages that a failed run left behind", async () => {
    await turnOn("checking");
    await service.start(owner);
    vi.spyOn(repository, "endBanks").mockRejectedValue(new Error("D1_ERROR: locked"));
    await expect(deliver(consume, await take())).resolves.toBe(3);
    expect(queue.waiting).toHaveLength(3);
    pluggy.fetch.mockClear();

    await deliverAll();

    expect(pluggy.fetch).not.toHaveBeenCalled();
    await expect(service.getStatus(owner)).resolves.toMatchObject({ state: "failed" });
  });
});

describe("another user", () => {
  it("does not see the run or have an account read by a message", async () => {
    const other = await createUser();
    const otherAccount = await createAccount(other);
    await turnOn("checking");
    await service.start(owner);
    await deliver(consume, await take());
    const message = await take();
    pluggy.fetch.mockClear();

    await deliver(consume, { ...message, accountId: otherAccount.id });
    await deliver(consume, { ...message, userId: other });

    expect(pluggy.fetch).not.toHaveBeenCalled();
    await expect(service.getStatus(other)).resolves.toEqual({
      state: "idle",
      lastCompletedAt: null,
      added: 0,
      failedAccountIds: [],
    });
    await expect(storedTransactions(other)).resolves.toEqual([]);
  });
});
