import { env } from "cloudflare:workers";
import { createLogger } from "@worker/platform/logger/logger";
import { createPlatform } from "@worker/platform/platform";
import { createQueueConsumer } from "@worker/queue";
import { DrizzleQueryError } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliverOnce } from "../../../../test/worker/fake-sync-queue";
import { SyncConsumer } from "./sync.consumer";
import type { SyncMessage } from "./sync.messages";
import type { SyncService } from "./sync.service";

const userId = "user-1";
const accountId = crypto.randomUUID();
const page: SyncMessage = {
  type: "page",
  runId: crypto.randomUUID(),
  userId,
  accountId,
  after: "secret-cursor",
};

const process = vi.fn<SyncService["process"]>();
const fail = vi.fn<SyncService["fail"]>();
const { consume } = new SyncConsumer({ process, fail } as unknown as SyncService, createLogger());

let lines: string[];

beforeEach(() => {
  process.mockReset().mockResolvedValue();
  fail.mockReset().mockResolvedValue();
  lines = [];
  for (const method of ["debug", "info", "warn", "error", "log"] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => {
      lines.push(args.map(String).join(" "));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("consume", () => {
  it("passes on a valid message", async () => {
    await expect(deliverOnce(consume, page)).resolves.toBe("done");

    expect(process).toHaveBeenCalledExactlyOnceWith(page);
    expect(fail).not.toHaveBeenCalled();
    expect(lines).toEqual([]);
  });

  it.each([
    ["of an unknown type", { ...page, type: "secret-type" }],
    ["without a user", { ...page, userId: undefined }],
    ["with an account that is not an ID", { ...page, accountId: "secret-account" }],
    ["that is not an object", "secret-text"],
  ])("drops a message %s, and logs it without its content", async (_, body) => {
    await expect(deliverOnce(consume, body)).resolves.toBe("done");

    expect(process).not.toHaveBeenCalled();
    expect(lines).toEqual([expect.stringContaining("Invalid message")]);
    expect(lines[0]).not.toContain("secret");
  });

  it("logs a failed query with whose it was, but without its parameters", async () => {
    process.mockRejectedValue(
      new DrizzleQueryError("select ?", ["secret-description"], new Error("D1_ERROR: locked")),
    );

    await expect(deliverOnce(consume, page)).resolves.toBe("retry");

    expect(fail).not.toHaveBeenCalled();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      level: "error",
      source: "database",
      userId,
      accountId,
    });
    expect(lines[0]).not.toContain("secret");
  });

  it.each(["secret-text", undefined, { secret: "secret-field" }])(
    "logs without its content something thrown that is not an error: %j",
    async (thrown) => {
      process.mockRejectedValue(thrown);

      await expect(deliverOnce(consume, page)).resolves.toBe("retry");

      expect(lines).toHaveLength(1);
      expect(lines[0]).not.toContain("secret");
    },
  );

  it("logs both failures when giving up fails too", async () => {
    process.mockRejectedValue(new TypeError("first"));
    fail.mockRejectedValue(new TypeError("second"));

    await expect(deliverOnce(consume, page, 3)).resolves.toBe("retry");

    expect(fail).toHaveBeenCalledExactlyOnceWith(page);
    expect(lines).toEqual([expect.stringContaining("first"), expect.stringContaining("second")]);
  });
});

describe("createQueueConsumer", () => {
  it("builds a consumer that drops the message of a run that does not exist", async () => {
    const consumer = createQueueConsumer(createPlatform(env));

    await expect(deliverOnce(consumer, page)).resolves.toBe("done");

    expect(lines).toEqual([]);
  });
});
