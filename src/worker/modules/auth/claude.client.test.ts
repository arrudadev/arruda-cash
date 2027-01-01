import { createLogger } from "@worker/platform/logger/logger";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClaudeClientFetch, isClaudeClientDocument } from "./claude.client";

const logger = createLogger();
vi.spyOn(logger, "warn").mockImplementation(() => {});
vi.spyOn(logger, "error").mockImplementation(() => {});

beforeEach(() => {
  vi.clearAllMocks();
});

const documentUrl = "https://claude.ai/oauth/mcp-oauth-client-metadata";

describe("isClaudeClientDocument", () => {
  it("accepts the documents of Claude", () => {
    expect(isClaudeClientDocument(documentUrl)).toBe(true);
    expect(isClaudeClientDocument("https://claude.ai/oauth/claude-code-client-metadata")).toBe(
      true,
    );
  });

  it.each([
    "http://claude.ai/oauth/x",
    "https://claude.ai:8443/oauth/x",
    "https://claude.ai.example.com/oauth/x",
    "https://example.com/oauth/x",
    "https://user@claude.ai/oauth/x",
    "https://claude.ai/artifacts/x",
    "https://claude.ai/oauth/../artifacts/x",
    "https://127.0.0.1/oauth/x",
    "not a url",
  ])("refuses %s", (url) => {
    expect(isClaudeClientDocument(url)).toBe(false);
  });
});

describe("createClaudeClientFetch", () => {
  it("fetches the document without following redirects", async () => {
    const fetch = vi.fn(async () => Response.json({}));

    const response = await createClaudeClientFetch(fetch, logger)(documentUrl);

    expect(response.status).toBe(200);
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      documentUrl,
      expect.objectContaining({ method: "GET", redirect: "manual" }),
    );
    expect(logger.error).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("fetches nothing of another host", async () => {
    const fetch = vi.fn(async () => Response.json({}));

    await expect(
      createClaudeClientFetch(fetch, logger)("https://example.com/keys"),
    ).rejects.toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [302, "error"],
    [403, "error"],
    [503, "warn"],
  ] as const)("logs the answer %i, which the caller turns into a 400", async (status, level) => {
    const fetch = vi.fn(async () => new Response(null, { status }));

    const response = await createClaudeClientFetch(fetch, logger)(documentUrl);

    expect(response.status).toBe(status);
    expect(logger[level]).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ source: "claude", status }),
      "failure",
    );
  });

  it("logs that Claude did not answer", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("network");
    });

    await expect(createClaudeClientFetch(fetch, logger)(documentUrl)).rejects.toThrow("network");
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ source: "claude", kind: "unavailable" }),
      "failure",
    );
  });
});
