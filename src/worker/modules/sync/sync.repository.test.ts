import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { createUser } from "../../../../test/worker/create-user";
import { type AccountToRead, SyncRepository } from "./sync.repository";

const repository = new SyncRepository(createDatabase(env.DB));
const startedAt = new Date("2026-03-10T12:00:00Z");
const lastReadAt = startedAt;

type Account = Awaited<ReturnType<typeof createAccount>>;

let owner: string;
let other: string;
let account: Account;
let otherAccount: Account;

beforeEach(async () => {
  [owner, other] = [await createUser(), await createUser()];
  [account, otherAccount] = [await createAccount(owner), await createAccount(other)];
});

const toRead = (
  { id, pluggyAccountId, type }: Account,
  changes: Partial<AccountToRead> = {},
): AccountToRead => ({
  accountId: id,
  pluggyAccountId,
  type,
  readFrom: "2025-03-10",
  lastReadAt: null,
  ...changes,
});

const start = (userId: string, runId: string, previousRunId?: string) =>
  repository.startRun(userId, { runId, startedAt }, previousRunId);

/** Both users have a run with the same ID, so that only the user tells them apart. */
async function bothReading() {
  await start(owner, "run-1");
  await start(other, "run-1");
  await repository.saveAccounts(owner, "run-1", [toRead(account)]);
  await repository.saveAccounts(other, "run-1", [toRead(otherAccount)]);
  await repository.endBanks(owner, "run-1");
  await repository.endBanks(other, "run-1");
  return repository.findRun(other);
}

describe("startRun", () => {
  it("starts the first run of a user, which only that user finds", async () => {
    await expect(start(owner, "run-1")).resolves.toBe(true);

    await expect(repository.findRun(owner)).resolves.toEqual({
      runId: "run-1",
      stage: "banks",
      startedAt,
      updatedAt: startedAt,
      completedAt: null,
      accounts: [],
    });
    await expect(repository.findRun(other)).resolves.toBeUndefined();
  });

  it("starts only one of two at the same time", async () => {
    const first = await Promise.all([start(owner, "run-1"), start(owner, "run-2")]);
    expect(first.filter(Boolean)).toHaveLength(1);
    const current = (await repository.findRun(owner))?.runId;

    const next = await Promise.all([
      start(owner, "run-3", current),
      start(owner, "run-4", current),
    ]);
    expect(next.filter(Boolean)).toHaveLength(1);
  });

  it("keeps when a run last got to the end", async () => {
    await start(owner, "run-1");
    await repository.endBanks(owner, "run-1");
    const { completedAt } = (await repository.findRun(owner)) ?? {};
    expect(completedAt).toBeInstanceOf(Date);

    await start(owner, "run-2", "run-1");

    await expect(repository.findRun(owner)).resolves.toMatchObject({
      runId: "run-2",
      stage: "banks",
      completedAt,
    });
  });

  it("does not replace the run of another user", async () => {
    const before = await bothReading();

    await start(owner, "run-2", "run-1");

    await expect(repository.findRun(other)).resolves.toEqual(before);
  });
});

describe("saveAccounts", () => {
  it("saves what to read of each account", async () => {
    const second = await createAccount(owner, "credit_card");
    await start(owner, "run-1");

    await repository.saveAccounts(owner, "run-1", [
      toRead(account),
      toRead(second, { readFrom: "2025-12-10", lastReadAt }),
    ]);

    const run = await repository.findRun(owner);
    expect(run).toMatchObject({ stage: "banks", completedAt: null });
    expect(run?.accounts).toHaveLength(2);
    expect(run?.accounts).toContainEqual({
      accountId: second.id,
      status: "pending",
      pluggyAccountId: second.pluggyAccountId,
      type: "credit_card",
      readFrom: "2025-12-10",
    });
    await expect(repository.listLastReads(owner)).resolves.toContainEqual({
      accountId: second.id,
      pluggyAccountId: second.pluggyAccountId,
      readFrom: "2025-12-10",
      lastReadAt,
    });
  });

  it("leaves out of the run the accounts that only an older one included", async () => {
    const second = await createAccount(owner);
    await start(owner, "run-1");
    await repository.saveAccounts(owner, "run-1", [toRead(account), toRead(second)]);
    await start(owner, "run-2", "run-1");

    await repository.saveAccounts(owner, "run-2", [toRead(second)]);

    const run = await repository.findRun(owner);
    expect(run?.accounts.map(({ accountId }) => accountId)).toEqual([second.id]);
    await expect(repository.listLastReads(owner)).resolves.toHaveLength(2);
  });

  it("changes nothing after the stage of the banks or in an older run", async () => {
    await start(owner, "run-1");
    await repository.saveAccounts(owner, "run-1", [toRead(account)]);
    await repository.endBanks(owner, "run-1");
    const before = await repository.findRun(owner);
    const second = await createAccount(owner);

    await repository.saveAccounts(owner, "run-1", [toRead(second)]);
    await repository.saveAccounts(owner, "run-0", [toRead(second)]);

    await expect(repository.findRun(owner)).resolves.toEqual(before);
  });

  it("does not start again an account that the run already has", async () => {
    await start(owner, "run-1");
    await repository.saveAccounts(owner, "run-1", [toRead(account)]);
    await repository.settleAccount(owner, "run-1", account.id, { status: "done", lastReadAt });
    const before = await repository.findRun(owner);

    await repository.saveAccounts(owner, "run-1", [toRead(account, { readFrom: "2026-01-01" })]);

    await expect(repository.findRun(owner)).resolves.toEqual(before);
  });

  it("does not include an account of another user or change their run", async () => {
    await start(owner, "run-1");
    await start(other, "run-1");
    const before = await repository.findRun(other);

    await expect(repository.saveAccounts(owner, "run-1", [toRead(otherAccount)])).rejects.toThrow();
    await repository.saveAccounts(owner, "run-1", [toRead(account)]);

    await expect(repository.findRun(other)).resolves.toEqual(before);
    await expect(repository.listLastReads(other)).resolves.toEqual([]);
  });
});

describe("endBanks", () => {
  it("completes a run with no accounts", async () => {
    await start(owner, "run-1");

    await repository.endBanks(owner, "run-1");

    await expect(repository.findRun(owner)).resolves.toMatchObject({
      stage: "accounts",
      completedAt: expect.any(Date),
      accounts: [],
    });
  });

  it("does not complete a run with an account to read", async () => {
    await start(owner, "run-1");
    await repository.saveAccounts(owner, "run-1", [toRead(account)]);

    await repository.endBanks(owner, "run-1");

    await expect(repository.findRun(owner)).resolves.toMatchObject({
      stage: "accounts",
      completedAt: null,
    });
  });

  it("changes neither the current run because of an older one nor the run of another user", async () => {
    await start(owner, "run-1");
    await start(other, "run-1");
    const before = await repository.findRun(other);

    await repository.endBanks(owner, "run-0");
    await expect(repository.findRun(owner)).resolves.toMatchObject({ stage: "banks" });
    await repository.endBanks(owner, "run-1");

    await expect(repository.findRun(other)).resolves.toEqual(before);
  });
});

describe("listLastReads", () => {
  it("does not list those of another user", async () => {
    await bothReading();

    const reads = await repository.listLastReads(owner);

    expect(reads.map(({ accountId }) => accountId)).toEqual([account.id]);
  });
});

describe("beginStep", () => {
  it("records progress only in the run of the user", async () => {
    await start(owner, "run-1");
    await start(other, "run-1");
    const before = await repository.findRun(other);

    await expect(repository.beginStep(owner, "run-1")).resolves.toBe(true);

    const run = await repository.findRun(owner);
    expect(run?.updatedAt.getTime()).toBeGreaterThan(startedAt.getTime());
    await expect(repository.findRun(other)).resolves.toEqual(before);
  });

  it("refuses a step of an older run or of one that failed", async () => {
    await start(owner, "run-1");
    await expect(repository.beginStep(owner, "run-0")).resolves.toBe(false);
    await expect(repository.findRun(owner)).resolves.toMatchObject({ updatedAt: startedAt });
    await repository.failRun(owner, "run-1");
    const failed = await repository.findRun(owner);

    await expect(repository.beginStep(owner, "run-1")).resolves.toBe(false);

    await expect(repository.findRun(owner)).resolves.toEqual(failed);
  });

  it("refuses an account of a run that failed", async () => {
    await start(owner, "run-1");
    await repository.saveAccounts(owner, "run-1", [toRead(account)]);
    await expect(repository.beginStep(owner, "run-1", account.id)).resolves.toBe(true);
    await repository.failRun(owner, "run-1");

    await expect(repository.beginStep(owner, "run-1", account.id)).resolves.toBe(false);
  });

  it("refuses the banks and an account that already ended, without recording progress", async () => {
    const second = await createAccount(owner);
    await start(owner, "run-1");
    await repository.saveAccounts(owner, "run-1", [toRead(account), toRead(second)]);
    await repository.endBanks(owner, "run-1");
    await repository.settleAccount(owner, "run-1", account.id, { status: "failed" });
    const before = await repository.findRun(owner);

    await expect(repository.beginStep(owner, "run-1")).resolves.toBe(false);
    await expect(repository.beginStep(owner, "run-1", account.id)).resolves.toBe(false);
    await expect(repository.findRun(owner)).resolves.toEqual(before);

    await expect(repository.beginStep(owner, "run-1", second.id)).resolves.toBe(true);
  });

  it("refuses the account of another user", async () => {
    await bothReading();
    const before = await repository.findRun(owner);

    await expect(repository.beginStep(owner, "run-1", otherAccount.id)).resolves.toBe(false);

    await expect(repository.findRun(owner)).resolves.toEqual(before);
  });
});

describe("failRun", () => {
  it("fails only the run of the user", async () => {
    await start(owner, "run-1");
    await start(other, "run-1");
    const before = await repository.findRun(other);

    await repository.failRun(owner, "run-1");

    await expect(repository.findRun(owner)).resolves.toMatchObject({
      stage: "failed",
      completedAt: null,
    });
    await expect(repository.findRun(other)).resolves.toEqual(before);
  });

  it("does not fail a run that is past the banks", async () => {
    await bothReading();

    await repository.failRun(owner, "run-1");

    await expect(repository.findRun(owner)).resolves.toMatchObject({ stage: "accounts" });
  });

  it("does not fail the current run because of an older one", async () => {
    await start(owner, "run-1");

    await repository.failRun(owner, "run-0");

    await expect(repository.findRun(owner)).resolves.toMatchObject({ stage: "banks" });
  });
});

describe("settleAccount", () => {
  it("completes the run with the last account, in whatever order they end", async () => {
    const second = await createAccount(owner);
    await start(owner, "run-1");
    await repository.saveAccounts(owner, "run-1", [toRead(account), toRead(second)]);
    await repository.endBanks(owner, "run-1");

    await repository.settleAccount(owner, "run-1", second.id, { status: "done", lastReadAt });
    await expect(repository.findRun(owner)).resolves.toMatchObject({ completedAt: null });
    await repository.settleAccount(owner, "run-1", account.id, { status: "failed" });

    const run = await repository.findRun(owner);
    expect(run?.completedAt).toBeInstanceOf(Date);
    expect(
      Object.fromEntries(run?.accounts.map((item) => [item.accountId, item.status]) ?? []),
    ).toEqual({ [account.id]: "failed", [second.id]: "done" });
  });

  it("leaves it to the end of the banks to complete a run whose accounts ended before", async () => {
    await start(owner, "run-1");
    await repository.saveAccounts(owner, "run-1", [toRead(account)]);

    await repository.settleAccount(owner, "run-1", account.id, { status: "done", lastReadAt });
    await expect(repository.findRun(owner)).resolves.toMatchObject({
      completedAt: null,
      accounts: [{ status: "done" }],
    });
    await repository.endBanks(owner, "run-1");

    await expect(repository.findRun(owner)).resolves.toMatchObject({
      completedAt: expect.any(Date),
    });
  });

  it("keeps the last complete read of an account that fails", async () => {
    await start(owner, "run-1");
    await repository.saveAccounts(owner, "run-1", [toRead(account, { lastReadAt })]);

    await repository.settleAccount(owner, "run-1", account.id, { status: "failed" });

    await expect(repository.listLastReads(owner)).resolves.toMatchObject([{ lastReadAt }]);
  });

  it("does not change an account that already ended or is in a newer run", async () => {
    await start(owner, "run-1");
    await repository.saveAccounts(owner, "run-1", [toRead(account)]);
    await repository.endBanks(owner, "run-1");
    await repository.settleAccount(owner, "run-1", account.id, { status: "done", lastReadAt });

    await env.DB.prepare("UPDATE sync_run SET updated_at = 1000, completed_at = 1000").run();
    const before = await repository.findRun(owner);

    await repository.settleAccount(owner, "run-1", account.id, { status: "failed" });
    await expect(repository.findRun(owner)).resolves.toEqual(before);

    await start(owner, "run-2", "run-1");
    await repository.saveAccounts(owner, "run-2", [toRead(account)]);
    await repository.settleAccount(owner, "run-1", account.id, { status: "failed" });
    await expect(repository.findRun(owner)).resolves.toMatchObject({
      runId: "run-2",
      completedAt: expect.any(Date),
      accounts: [{ status: "pending" }],
    });
  });

  it("does not settle the account of another user", async () => {
    const before = await bothReading();

    await repository.settleAccount(owner, "run-1", otherAccount.id, { status: "failed" });

    await expect(repository.findRun(other)).resolves.toEqual(before);
    await expect(repository.findRun(owner)).resolves.toMatchObject({
      accounts: [{ accountId: account.id, status: "pending" }],
    });
  });
});
