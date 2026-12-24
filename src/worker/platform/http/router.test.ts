import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createLogger } from "../logger/logger";
import { AppError, ConflictError } from "./app-error";
import { ExternalServiceError } from "./external-service-error";
import { createRouter } from "./router";
import { validate } from "./validate";

const logger = createLogger();
vi.spyOn(logger, "info").mockImplementation(() => {});
vi.spyOn(logger, "warn").mockImplementation(() => {});
vi.spyOn(logger, "error").mockImplementation(() => {});

beforeEach(() => {
  vi.clearAllMocks();
});

function buildRouter() {
  const router = createRouter({ logger });
  router.get("/conflict", () => {
    throw new ConflictError("Already exists");
  });
  router.get("/crash", () => {
    throw new Error("secret detail");
  });
  router.get("/outside", () => {
    const cause = new ExternalServiceError("pluggy", "unavailable", 503, "GET /items");
    throw new AppError(502, "OUTSIDE_UNAVAILABLE", "It did not answer", { cause });
  });
  router.get("/signed-in/crash", (c) => {
    c.set("userId", "user-1");
    throw new Error("secret detail");
  });
  router.post("/items", validate("json", z.object({ name: z.string().min(1) })), (c) =>
    c.json(c.req.valid("json"), 201),
  );
  return router;
}

function postItem(body: unknown) {
  return buildRouter().request("/items", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("createRouter", () => {
  it("translates application errors", async () => {
    const response = await buildRouter().request("/conflict");

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: {
        code: "CONFLICT",
        message: "Already exists",
        requestId: response.headers.get("x-request-id"),
      },
    });
  });

  it("hides unexpected errors and answers with what finds them in the logs", async () => {
    const response = await buildRouter().request("/signed-in/crash");

    expect(response.status).toBe(500);
    const requestId = response.headers.get("x-request-id");
    await expect(response.json()).resolves.toEqual({
      error: { code: "INTERNAL_ERROR", message: "Internal server error", requestId },
    });
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      {
        requestId,
        userId: "user-1",
        code: "INTERNAL_ERROR",
        source: "app",
        error: expect.any(Error),
      },
      "failure",
    );
  });

  it("logs the failure of an outside service with where it comes from", async () => {
    await buildRouter().request("/outside");

    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        code: "OUTSIDE_UNAVAILABLE",
        source: "pluggy",
        kind: "unavailable",
        status: 503,
        operation: "GET /items",
      }),
      "failure",
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it.each(["/conflict", "/missing"])("does not log %s as a failure", async (path) => {
    await buildRouter().request(path);

    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("returns JSON for unknown routes", async () => {
    const response = await buildRouter().request("/missing");

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it.each([
    ["/conflict", 409, "CONFLICT", undefined],
    ["/signed-in/crash", 500, "INTERNAL_ERROR", "user-1"],
    ["/missing", 404, "NOT_FOUND", undefined],
  ])("logs the request to %s", async (path, status, code, userId) => {
    await buildRouter().request(path);

    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ method: "GET", path, status, code, userId }),
      "request",
    );
  });
});

describe("response headers", () => {
  it.each(["/conflict", "/crash", "/missing"])("protects the response of %s", async (path) => {
    const { headers } = await buildRouter().request(path);

    expect(headers.get("cache-control")).toBe("no-store");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("x-frame-options")).toBe("DENY");
  });
});

describe("validate", () => {
  it("passes parsed input to the handler", async () => {
    const response = await postItem({ name: "a", ignored: true });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ name: "a" });
  });

  it("rejects invalid input with the failing paths", async () => {
    const response = await postItem({ name: "" });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR", issues: [{ path: "name" }] },
    });
  });
});
