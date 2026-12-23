import { DrizzleQueryError } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLogger } from "./logger";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createLogger", () => {
  it("writes one JSON line that includes the child context", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    createLogger().child({ requestId: "1" }).info({ status: 200 }, "hello");

    expect(info).toHaveBeenCalledOnce();
    expect(JSON.parse(info.mock.calls[0]?.[0])).toEqual({
      level: "info",
      message: "hello",
      requestId: "1",
      status: 200,
    });
  });

  it.each([
    ["debug", "debug"],
    ["info", "info"],
    ["warn", "warn"],
    ["error", "error"],
    ["fatal", "error"],
  ] as const)("writes %s lines through console.%s", (level, method) => {
    const spies = {
      debug: vi.spyOn(console, "debug").mockImplementation(() => {}),
      info: vi.spyOn(console, "info").mockImplementation(() => {}),
      warn: vi.spyOn(console, "warn").mockImplementation(() => {}),
      error: vi.spyOn(console, "error").mockImplementation(() => {}),
    };

    createLogger()[level]("hello");

    for (const [name, spy] of Object.entries(spies)) {
      expect(spy).toHaveBeenCalledTimes(name === method ? 1 : 0);
    }
    expect(JSON.parse(spies[method].mock.calls[0]?.[0])).toEqual({ level, message: "hello" });
  });

  it("serializes errors", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    createLogger().error({ error: new Error("boom") }, "failed");

    expect(JSON.parse(error.mock.calls[0]?.[0]).error).toMatchObject({
      type: "Error",
      message: "boom",
      stack: expect.stringMatching(/^at /),
    });
  });

  it.each([
    ["under any key", (error: Error) => createLogger().error({ reason: error }, "failed")],
    ["without a message", (error: Error) => createLogger().error({ error })],
    ["as the only argument", (error: Error) => createLogger().error(error)],
  ])("never writes query parameters when an error is logged %s", (_case, log) => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    log(new DrizzleQueryError("select ?", ["ana@example.com"]));

    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0]?.[0]).toContain("select ?");
    expect(spy.mock.calls[0]?.[0]).not.toContain("ana@example.com");
  });
});
