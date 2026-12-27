import { DrizzleQueryError } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger } from "../logger/logger";
import { AppError } from "./app-error";
import { type ExternalFailureKind, ExternalServiceError } from "./external-service-error";
import { logFailure } from "./log-failure";

const logger = createLogger();
vi.spyOn(logger, "warn").mockImplementation(() => {});
vi.spyOn(logger, "error").mockImplementation(() => {});

beforeEach(() => {
  vi.clearAllMocks();
});

const outside = (kind: ExternalFailureKind) =>
  new ExternalServiceError("pluggy", kind, undefined, "GET /items");

describe("logFailure", () => {
  it.each([
    ["unavailable", "warn"],
    ["not_found", "warn"],
    ["unauthorized", "error"],
    ["rejected", "error"],
    ["invalid_response", "error"],
  ] as const)("logs an outside service that is %s as %s", (kind, level) => {
    logFailure(logger, outside(kind), { bankId: "bank-1", accountId: "account-1" });

    expect(logger[level]).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ source: "pluggy", kind, bankId: "bank-1", accountId: "account-1" }),
      "failure",
    );
  });

  it("keeps the service as the source of a failure that has its own cause", () => {
    const error = new ExternalServiceError(
      "pluggy",
      "unavailable",
      undefined,
      "GET /items",
      undefined,
      { cause: new TypeError("Too many subrequests") },
    );

    logFailure(logger, error);

    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ source: "pluggy", error }),
      "failure",
    );
  });

  it.each([
    ["a failed query", new DrizzleQueryError("select 1", [], new Error("boom")), "database"],
    ["an error of D1", new Error("D1_ERROR: no such table"), "database"],
    [
      "an application error caused by D1",
      new AppError(500, "X", "x", { cause: new Error("D1_ERROR: locked") }),
      "database",
    ],
    ["anything else", new TypeError("x is undefined"), "app"],
  ])("tells the source of %s", (_, error, source) => {
    logFailure(logger, error);

    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ source }),
      "failure",
    );
  });
});
