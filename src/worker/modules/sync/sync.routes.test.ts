import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { AccountsRepository } from "@worker/modules/accounts/accounts.repository";
import { createPlatform } from "@worker/platform/platform";
import { createQueueConsumer } from "@worker/queue";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccount } from "../../../../test/worker/create-account";
import { fakePluggy } from "../../../../test/worker/fake-pluggy";
import { deliver, fakeSyncQueue } from "../../../../test/worker/fake-sync-queue";
import { type Person, signIn } from "../../../../test/worker/sign-in";

const platform = createPlatform(env);
const idle = { state: "idle", lastCompletedAt: null, added: 0, failedAccountIds: [] };

let ana: Person;
let bia: Person;
let queue: ReturnType<typeof fakeSyncQueue>;
let app: ReturnType<typeof createApp>;
let consume: ReturnType<typeof createQueueConsumer>;

beforeAll(async () => {
  ana = await signIn("ana@example.com");
  bia = await signIn("bia@example.com");
});

beforeEach(() => {
  queue = fakeSyncQueue();
  const configured = {
    ...platform,
    config: {
      ...platform.config,
      pluggy: {
        clientId: "fake-client-id",
        clientSecret: "fake-client-secret",
        ownerUserId: ana.id,
      },
    },
    syncQueue: queue as unknown as Queue,
  };
  app = createApp(configured);
  consume = createQueueConsumer(configured);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const call = (person: Person, method: string, target = app) =>
  target.request("http://localhost/api/sync", { method, headers: { cookie: person.cookie } });

describe("/api/sync", () => {
  it.each(["GET", "POST"])("needs a session to %s", async (method) => {
    const response = await call({ id: "", cookie: "" }, method);

    expect(response.status).toBe(401);
    expect(queue.waiting).toEqual([]);
  });

  it("answers who is not the owner as an app without credentials", async () => {
    const answers = [
      await call(bia, "POST"),
      await call(ana, "POST", createApp({ ...platform, syncQueue: queue as unknown as Queue })),
    ];

    for (const response of answers) {
      expect(response.status).toBe(409);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "PLUGGY_NOT_CONFIGURED" },
      });
    }
    expect(queue.waiting).toEqual([]);
    const status = await call(ana, "GET");
    expect(status.status).toBe(200);
    await expect(status.json()).resolves.toEqual(idle);
  });

  it("runs from the request to the end, and only its owner sees it", async () => {
    const pluggy = fakePluggy();
    vi.stubGlobal("fetch", pluggy.fetch);
    const account = await createAccount(ana.id);
    const repository = new AccountsRepository(platform.database);
    await repository.updateAccount(ana.id, account.id, { syncEnabled: true });
    const [bank] = await repository.listBanks(ana.id);
    pluggy.items[bank?.pluggyItemId ?? ""] = {
      accounts: [{ id: account.pluggyAccountId, name: "Conta", number: "0000" }],
    };
    pluggy.transactions[account.pluggyAccountId] = [{ id: "a", date: new Date().toISOString() }];

    const response = await call(ana, "POST");

    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toEqual({ ...idle, state: "running" });
    expect(queue.waiting).toEqual([{ type: "banks", runId: expect.any(String), userId: ana.id }]);

    while (queue.waiting.length) {
      await deliver(consume, queue.waiting.shift());
    }

    await expect((await call(ana, "GET")).json()).resolves.toEqual({
      state: "finished",
      lastCompletedAt: expect.any(String),
      added: 1,
      failedAccountIds: [],
    });
    await expect((await call(bia, "GET")).json()).resolves.toEqual(idle);
  });

  it("logs once that the queue did not take the message, and answers a 500", async () => {
    queue.send.mockRejectedValueOnce(new Error("The queue is down"));
    const log = vi.spyOn(platform.logger, "error").mockImplementation(() => {});

    const response = await call(ana, "POST");

    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ source: "app", userId: ana.id }),
      "failure",
    );
    await expect((await call(ana, "GET")).json()).resolves.toMatchObject({ state: "failed" });
  });
});
