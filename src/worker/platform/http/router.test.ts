import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createLogger } from "../logger/logger";
import { ConflictError } from "./app-error";
import { createRouter } from "./router";
import { validate } from "./validate";

const logger = createLogger();
vi.spyOn(logger, "info").mockImplementation(() => {});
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
      error: { code: "CONFLICT", message: "Already exists" },
    });
  });

  it("hides and logs unexpected errors", async () => {
    const response = await buildRouter().request("/crash");

    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret detail");
    expect(logger.error).toHaveBeenCalledOnce();
  });

  it("returns JSON for unknown routes", async () => {
    const response = await buildRouter().request("/missing");

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it.each([
    ["/conflict", 409],
    ["/crash", 500],
    ["/missing", 404],
  ])("logs the request to %s", async (path, status) => {
    await buildRouter().request(path);

    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ method: "GET", path, status }),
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
